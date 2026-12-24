// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  GENERATED_MARK,
  MAIN_LIMIT,
  bundleFunction,
  findGenerated,
  interpreterGaps,
  reportLines,
  syncFunctions,
} from './functions-build.mjs'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function put(file: string, text: string) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'fb-'))
  dirs.push(root)
  return { root, appDir: join(root, 'app') }
}

function lib(root: string, name: string, files: Record<string, string>, version = '1.0.0') {
  const base = join(root, 'node_modules', name)
  put(join(base, 'package.json'), JSON.stringify({ name, version, module: 'index.js' }))
  for (const [f, text] of Object.entries(files)) put(join(base, f), text)
}

function action(appDir: string, name: string, code: string) {
  put(join(appDir, 'functions', name, 'index.js'), code)
  return join(appDir, 'functions', name, 'main.js')
}

describe('findGenerated', () => {
  it('lists folders with index.js sorted, none without functions', () => {
    const { appDir } = makeRoot()
    expect(findGenerated(appDir)).toEqual([])
    action(appDir, 'b', 'export default 1')
    action(appDir, 'a', 'export default 1')
    put(join(appDir, 'functions', 'c', 'main.js'), 'x')
    const found = findGenerated(appDir)
    expect(found.map((f) => f.name)).toEqual(['a', 'b'])
    expect(found[0]?.target).toBe(join(appDir, 'functions', 'a', 'main.js'))
  })
})

describe('bundle', () => {
  it('joins neighbours and a library into one module that runs', async () => {
    const { root, appDir } = makeRoot()
    lib(root, 'fake-math', { 'index.js': 'export function triple(n) { return n * 3 }' })
    put(join(appDir, 'lib', 'x.js'), 'export const base = 4')
    put(join(appDir, 'functions', 'sum', 'calc.js'), "import { triple } from 'fake-math'\nexport const f = (n) => triple(n)")
    action(
      appDir,
      'sum',
      "import { f } from './calc.js'\nimport { base } from '../../lib/x.js'\nexport default async function (ctx) { return f(base) + ctx.extra }",
    )
    const r = await bundleFunction(root, appDir, 'sum')
    if (!r.ok) throw new Error(JSON.stringify(r.problem))
    expect(r.code.startsWith(GENERATED_MARK + '\n')).toBe(true)
    expect(r.code).not.toMatch(/^\s*(import|export \{[^}]*\} from)\s/m)
    expect(r.code).not.toMatch(/require\(/)
    const out = join(root, 'out.mjs')
    writeFileSync(out, r.code)
    const mod = await import(pathToFileURL(out).href)
    expect(await mod.default({ extra: 1 })).toBe(13)
  })
})

describe('node modules and unresolved', () => {
  it('names the library and what it wants, keeping the old main.js', async () => {
    const { root, appDir } = makeRoot()
    lib(root, 'needs-fs', { 'index.js': "import fs from 'fs'\nexport default () => fs" })
    lib(root, '@sc/needs-net', { 'index.js': "import n from 'node:net'\nexport default () => n" })
    // Installed, but its exports only have a version for Node: it does not resolve for the actions.
    put(join(root, 'node_modules', 'node-only', 'package.json'), JSON.stringify({ name: 'node-only', version: '1.0.0', exports: { node: './i.js' } }))
    put(join(root, 'node_modules', 'node-only', 'i.js'), 'export default 1')
    const cases: [string, string, object][] = [
      ['a', "import l from 'needs-fs'\nexport default () => l()", { kind: 'node_module', library: 'needs-fs', wants: 'fs' }],
      ['b', "import l from '@sc/needs-net'\nexport default () => l()", { kind: 'node_module', library: '@sc/needs-net', wants: 'net' }],
      ['c', "import fs from 'fs'\nexport default () => fs", { kind: 'node_module', library: null, wants: 'fs' }],
      ['d', "import z from 'not-installed'\nexport default () => z", { kind: 'unresolved', wants: 'not-installed', package: 'not-installed', installed: false }],
      ['e', "import h from './helpers.js'\nexport default () => h", { kind: 'unresolved', wants: './helpers.js', package: null, installed: false }],
      ['f', "import t from '@acme/tools/sub'\nexport default () => t", { kind: 'unresolved', package: '@acme/tools', installed: false }],
      ['g', "import o from 'node-only'\nexport default () => o", { kind: 'unresolved', package: 'node-only', installed: true }],
    ]
    for (const [name, code, expected] of cases) {
      const main = action(appDir, name, code)
      const old = GENERATED_MARK + '\nold\n'
      writeFileSync(main, old)
      const report = await syncFunctions(root, appDir, { names: [name] })
      expect(report.failed).toHaveLength(1)
      expect(report.failed[0]).toMatchObject({ name, ...expected })
      expect(readFileSync(main, 'utf8')).toBe(old)
    }
  })

  it('a hashbang in index.js does not push the mark off the first line', async () => {
    const { root, appDir } = makeRoot()
    const main = action(appDir, 'hb', '#!/usr/bin/env node\nexport default () => 1')
    const first = await syncFunctions(root, appDir)
    expect(first.rebuilt).toEqual(['hb'])
    expect(readFileSync(main, 'utf8').startsWith(GENERATED_MARK)).toBe(true)
    const second = await syncFunctions(root, appDir)
    expect(second).toMatchObject({ upToDate: ['hb'], failed: [] })
  })

  it('reports no_default and syntax errors', async () => {
    const { root, appDir } = makeRoot()
    action(appDir, 'nd', 'export const x = 1')
    action(appDir, 'bad', 'export default (')
    const nd = await bundleFunction(root, appDir, 'nd')
    expect(nd).toMatchObject({ ok: false, problem: { kind: 'no_default', name: 'nd' } })
    const bad = await bundleFunction(root, appDir, 'bad')
    expect(bad).toMatchObject({ ok: false, problem: { kind: 'error', name: 'bad', line: 1 } })
  })
})

describe('size', () => {
  it('minifies when the plain bundle is over the limit', async () => {
    const { root, appDir } = makeRoot()
    const id = 'a'.repeat(4000)
    let code = ''
    for (let i = 0; i < 300; i++) code += `function ${id}${i}(x) {\n    return x + ${i}\n}\n`
    code += `export default async function (ctx) { return ${id}1(1) }\n`
    // Only used names are kept by tree shaking: use them all.
    code += `globalThis.__u = [${Array.from({ length: 300 }, (_, i) => id + i).join(',')}]\n`
    action(appDir, 'big', code)
    const r = await bundleFunction(root, appDir, 'big')
    if (!r.ok) throw new Error(JSON.stringify(r.problem))
    expect(r.minified).toBe(true)
    expect(r.size).toBeLessThanOrEqual(MAIN_LIMIT)
    expect(r.code.split('\n')[0]).toBe(GENERATED_MARK)
  })

  it('fails with too_large when not even minified fits', async () => {
    const { root, appDir } = makeRoot()
    let s = ''
    let x = 12345
    while (s.length < 1.1 * 1024 * 1024) {
      x = (x * 1103515245 + 12345) & 0x7fffffff
      s += x.toString(36)
    }
    const main = action(appDir, 'huge', `const s = ${JSON.stringify(s)}\nexport default async function () { return s }`)
    writeFileSync(main, GENERATED_MARK + '\nold\n')
    const report = await syncFunctions(root, appDir)
    expect(report.failed[0]).toMatchObject({ kind: 'too_large', name: 'huge', limit: MAIN_LIMIT })
    expect((report.failed[0] as { size: number }).size).toBeGreaterThan(MAIN_LIMIT)
    expect(readFileSync(main, 'utf8')).toBe(GENERATED_MARK + '\nold\n')

    // The app declares more and it fits, unminified; with less, not even a small one does.
    writeFileSync(join(appDir, 'limits.json'), JSON.stringify({ definition_max_bytes: 2 * MAIN_LIMIT }))
    expect(await bundleFunction(root, appDir, 'huge')).toMatchObject({ ok: true, minified: false })
    writeFileSync(join(appDir, 'limits.json'), JSON.stringify({ definition_max_bytes: 10 }))
    expect(await bundleFunction(root, appDir, 'huge')).toMatchObject({ ok: false, problem: { kind: 'too_large', limit: 10 } })
  })
})

describe('determinism', () => {
  const layout = (root: string, version = '1.0.0', body = 'return n * 2') => {
    lib(root, 'dlib', { 'index.js': `export function f(n) { ${body} }` }, version)
    return action(join(root, 'app'), 'd', "import { f } from 'dlib'\nexport default async () => f(2)")
  }

  it('gives identical bytes twice and across roots', async () => {
    const a = makeRoot()
    const b = makeRoot()
    layout(a.root)
    layout(b.root)
    const r1 = await bundleFunction(a.root, a.appDir, 'd')
    const r2 = await bundleFunction(a.root, a.appDir, 'd')
    const r3 = await bundleFunction(b.root, b.appDir, 'd')
    if (!r1.ok || !r2.ok || !r3.ok) throw new Error('bundle failed')
    expect(r2.code).toBe(r1.code)
    expect(r3.code).toBe(r1.code)
  })

  it('does not rewrite what is up to date and remakes what changed', async () => {
    const { root, appDir } = makeRoot()
    const main = layout(root)
    const first = await syncFunctions(root, appDir)
    expect(first.rebuilt).toEqual(['d'])
    const before = statSync(main)
    const second = await syncFunctions(root, appDir)
    expect(second).toMatchObject({ rebuilt: [], upToDate: ['d'], failed: [] })
    const after = statSync(main)
    expect(after.ino).toBe(before.ino)
    expect(after.mtimeMs).toBe(before.mtimeMs)
    const text = readFileSync(main, 'utf8')
    layout(root, '2.0.0', 'return n * 5')
    const third = await syncFunctions(root, appDir)
    expect(third.rebuilt).toEqual(['d'])
    expect(readFileSync(main, 'utf8')).not.toBe(text)
  })

  it('with write false it says what is stale and writes nothing', async () => {
    const { root, appDir } = makeRoot()
    const main = layout(root)
    const report = await syncFunctions(root, appDir, { write: false })
    expect(report.rebuilt).toEqual(['d'])
    expect(() => statSync(main)).toThrow()
  })
})

describe('hand-written main.js', () => {
  it('is never touched', async () => {
    const { root, appDir } = makeRoot()
    const hand = join(appDir, 'functions', 'h', 'main.js')
    put(hand, 'export default async () => 1')
    const alone = await syncFunctions(root, appDir)
    expect(alone).toEqual({ rebuilt: [], upToDate: [], failed: [], gaps: [] })
    action(appDir, 'h', 'export default async () => 2')
    const both = await syncFunctions(root, appDir)
    expect(both.failed).toEqual([{ kind: 'handwritten', name: 'h' }])
    expect(readFileSync(hand, 'utf8')).toBe('export default async () => 1')
  })
})

describe('interpreterGaps', () => {
  it('finds the names the interpreter lacks, in order', () => {
    expect(interpreterGaps('Intl.NumberFormat; Buffer.from(1); Buffer(2); console.log(1); crypto.subtle; Function("x"); eval("1")')).toEqual([
      'Intl', 'Buffer', 'console', 'crypto', 'Function', 'eval',
    ])
    expect(interpreterGaps('new Function("a")')).toEqual(['Function'])
    expect(interpreterGaps('const m = await import(ctx.input.name)')).toEqual(['import()'])
  })
  it('ignores look-alikes', () => {
    expect(interpreterGaps('ctx.log(1); typeof x === "function"; foo.console.log; a.eval(1); myFunction(2); x.Buffer.from')).toEqual([])
  })
})

describe('reportLines', () => {
  const es = { LANG: 'es_MX.UTF-8' }
  const en = { LANG: 'en_US.UTF-8' }
  const problems = [
    { kind: 'node_module', name: 'a', library: 'lib', wants: 'fs', file: 'node_modules/lib/i.js', line: 2 },
    { kind: 'node_module', name: 'a', library: null, wants: 'fs', file: null, line: null },
    { kind: 'unresolved', name: 'a', wants: 'zzz/sub', package: 'zzz', installed: false, file: null, line: null },
    { kind: 'too_large', name: 'a', size: 2 * 1024 * 1024, limit: MAIN_LIMIT },
    { kind: 'no_default', name: 'a' },
    { kind: 'handwritten', name: 'a' },
    { kind: 'error', name: 'a', message: 'boom', file: 'app/functions/a/index.js', line: 3 },
  ] as const
  it('is empty for an empty report and silent for up to date', () => {
    expect(reportLines({ rebuilt: [], upToDate: ['a'], failed: [], gaps: [] }, es)).toEqual([])
  })
  it('speaks Spanish and English', () => {
    const report = { rebuilt: ['a'], upToDate: [], failed: [...problems], gaps: [{ name: 'a', globals: ['console', 'Intl'] }] }
    const s = reportLines(report as never, es)
    const e = reportLines(report as never, en)
    expect(s).toHaveLength(9)
    expect(e).toHaveLength(9)
    expect(s[0]).toBe('main.js rehecho: app/functions/a/main.js')
    expect(e[0]).toBe('main.js remade: app/functions/a/main.js')
    expect(s[1]).toContain('usa la librería lib, que pide «fs»')
    expect(e[1]).toContain('uses the library lib')
    expect(s[2]).toContain('El código de la acción a pide «fs»')
    expect(s[3]).toContain('npm install zzz -w app')
    expect(e[3]).toContain('npm install zzz -w app')
    expect(s[4]).toMatch(/2,097,152 bytes.*1,048,576.*minificada/)
    expect(e[4]).toMatch(/2,097,152 bytes.*1,048,576.*minified/)
    expect(s[5]).toContain('export default async function (ctx)')
    expect(s[6]).toContain('borra main.js')
    expect(e[6]).toContain('delete main.js')
    expect(s[7]).toContain('boom')
    expect(s[7]).toContain('app/functions/a/index.js:3')
    expect(s[8]).toContain('console, Intl')
    expect(s[8]).toContain('ctx.log')
    expect(e[8]).toContain('function.md')
    for (const l of s) expect(l).not.toMatch(/\bthe action\b/)
  })
  it('an unresolved file or a library installed for Node only is never told to npm install', () => {
    const line = (p: object) => reportLines({ rebuilt: [], upToDate: [], failed: [p as never], gaps: [] }, en)[0]!
    const file = line({ kind: 'unresolved', name: 'a', wants: './helpers.js', package: null, installed: false, file: null, line: null })
    expect(file).toContain('check the path')
    expect(file).not.toContain('npm install')
    const nodeOnly = line({ kind: 'unresolved', name: 'a', wants: 'node-only', package: 'node-only', installed: true, file: null, line: null })
    expect(nodeOnly).toContain('is installed')
    expect(nodeOnly).not.toContain('npm install')
  })
})
