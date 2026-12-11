import Ajv2020 from 'ajv/dist/2020.js'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
// @ts-expect-error .mjs bootstrap module, without types
import { buildReference, KINDS, staleReference } from '../bin/guide.mjs'

// The guide for AIs (`base/guide/`) says only what the code does: the reference is the one generated from the schemas,
// each example in the recipes passes its schema, and all of them together form an app that compiles and packages
// without touching the base. No global caps on pages or bytes, except the reading that starts every conversation:
// `pick-up.md` weighs at most 3,000 bytes per language.
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const schemas = join(root, 'base', 'schemas')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-guide-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

const LANGS = ['en', 'es']

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}

interface Block {
  page: string
  lang: string
  info: string
  file?: string
  fragment?: string
  code: string
}

/** The code blocks of a page, with their `file=` or `fragment=`. */
function blocksOf(path: string): Block[] {
  const text = readFileSync(path, 'utf8')
  const out: Block[] = []
  const re = /^```([^\n]*)\n([\s\S]*?)^```$/gm
  for (const m of text.matchAll(re)) {
    const info = m[1]!.trim()
    const file = /\bfile=(\S+)/.exec(info)?.[1]
    const fragment = /\bfragment=(\S+)/.exec(info)?.[1]
    out.push({ page: relative(here, path), lang: relative(here, path).split('/')[0]!, info, file, fragment, code: m[2]! })
  }
  return out
}

const pages = walk(here).filter((p) => p.endsWith('.md'))
const recipePages = (lang: string) => pages.filter((p) => relative(here, p).startsWith(`${lang}/`) && !relative(here, p).startsWith(`${lang}/reference/`))
const allBlocks = LANGS.flatMap((lang) => recipePages(lang).flatMap(blocksOf))

const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true })
ajv.addFormat('date-time', true)
for (const file of readdirSync(schemas).filter((f) => f.endsWith('.schema.json'))) ajv.addSchema(JSON.parse(readFileSync(join(schemas, file), 'utf8')))
const validator = (ref: string) => ajv.getSchema(`https://villapps.com/contract/v1/schemas/${ref}`)!

/** The atom kind of a file in `app/` by its location, or `null` if it is not an atom. */
function kindOf(path: string): { kind: string; name: string } | null {
  const rules: Array<[RegExp, string]> = [
    [/^app\/app\.json$/, 'app'],
    [/^app\/screens\/([^/]+)\/screen\.json$/, 'screen'],
    [/^app\/menus\/([^/]+)\.json$/, 'menu'],
    [/^app\/queries\/([^/]+)\.json$/, 'query'],
    [/^app\/tools\/([^/]+)\.json$/, 'tool'],
    [/^app\/ai-steps\/([^/]+)\.json$/, 'ai-step'],
    [/^app\/functions\/([^/]+)\/function\.json$/, 'function'],
    [/^app\/loads\/([^/]+)\/load\.json$/, 'load'],
    [/^app\/sources\/([^/]+)\/source\.json$/, 'source'],
    [/^app\/entries\/([^/]+)\.json$/, 'entry'],
    [/^app\/field-types\/([^/]+)\/type\.json$/, 'field-type'],
  ]
  for (const [re, kind] of rules) {
    const m = re.exec(path)
    if (m) return { kind, name: m[1] ?? '' }
  }
  return null
}

const flatMessages = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === 'string')

/** An object with some properties of an atom: each one passes its part of the schema (and none is made up). */
const partOf = (schema: string) => (value: unknown) => {
  const errors = Object.entries(value as Record<string, unknown>).flatMap(([key, part]): unknown[] => {
    const f = ajv.getSchema(`https://villapps.com/contract/v1/schemas/${schema}#/properties/${key}`)
    if (!f) return [`${schema} no tiene ${key}`]
    return f(part) ? [] : (f.errors ?? [])
  })
  return { ok: errors.length === 0 && Object.keys(value as object).length > 0, errors }
}

const FRAGMENTS: Record<string, (value: unknown) => { ok: boolean; errors: unknown }> = {
  field: (v) => {
    const f = validator('screen.schema.json#/$defs/field')
    return { ok: f(v) as boolean, errors: f.errors }
  },
  'menu-entry': (v) => {
    const f = validator('menu.schema.json#/$defs/entry')
    return { ok: f(v) as boolean, errors: f.errors }
  },
  list: (v) => {
    const f = validator('screen.schema.json#/$defs/list')
    return { ok: f(v) as boolean, errors: f.errors }
  },
  messages: (v) => ({ ok: flatMessages(v), errors: 'a flat map of key to text' }),
  'screen-part': partOf('screen.schema.json'),
  'menu-part': partOf('menu.schema.json'),
  'app-part': partOf('app.schema.json'),
  biometrics: (v) => {
    const f = validator('screen.schema.json#/properties/biometrics')
    return { ok: f(v) as boolean, errors: f.errors }
  },
  notices: (v) => {
    const f = validator('screen.schema.json#/properties/notices')
    return { ok: f(v) as boolean, errors: f.errors }
  },
}

describe('guide for AIs · the reference comes from the schemas', () => {
  it('the reference pages are the ones generated today from base/schemas (npm run guide)', () => {
    expect(staleReference(root)).toEqual([])
  })

  it('no property or definition is left with an empty summary', () => {
    for (const [page, text] of Object.entries(buildReference(root) as Record<string, string>)) {
      const empty = text.split('\n').filter((l) => /^- `[^`]+` \([^)]+\): {1,2}(?:(?:o|or) )*\./.test(l))
      expect(empty, page).toEqual([])
    }
  })

  it('each atom kind and each property of its schema appears on its page, in both languages', () => {
    const generated = buildReference(root) as Record<string, string>
    const atomSchemas = (KINDS as Array<{ kind: string; schema: string }>).map((k) => k.schema)
    // common.schema.json has its own page; manifest.schema.json describes base/manifest.json, which the base maintains
    // with `npm run manifest` and the AI does not write, so it is not an atom kind.
    const notAtoms = new Set(['common.schema.json', 'manifest.schema.json'])
    for (const file of readdirSync(schemas).filter((f) => f.endsWith('.schema.json') && !notAtoms.has(f))) {
      // The schemas that are not an atom's (the per-record rule, the invitation) have no reference page: a recipe
      // names them in both languages.
      if (!atomSchemas.includes(file)) {
        for (const lang of LANGS) {
          const named = recipePages(lang).some((p) => readFileSync(p, 'utf8').includes(`base/schemas/${file}`))
          expect(named, `${lang}: ninguna receta nombra base/schemas/${file}`).toBe(true)
        }
        continue
      }
      const schema = JSON.parse(readFileSync(join(schemas, file), 'utf8'))
      const kind = file.replace('.schema.json', '')
      for (const lang of LANGS) {
        const page = generated[`${lang}/reference/${kind}.md`]
        expect(page, `${lang}/reference/${kind}.md`).toBeTruthy()
        for (const prop of Object.keys(schema.properties)) expect(page, `${kind}.${prop}`).toContain(`\`${prop}\``)
      }
    }
  })
})

describe('guide for AIs · the reference descends into nested properties', () => {
  const page = (kind: string, lang = 'en') => (buildReference(root) as Record<string, string>)[`${lang}/reference/${kind}.md`]!
  type Schema = { properties?: Record<string, Schema | boolean>; items?: Schema; $ref?: string; $defs?: Record<string, Schema> }
  /** Each property declared inside another, inline. */
  const nested = (schema: Schema | boolean, inside: boolean, out: Set<string>) => {
    if (typeof schema !== 'object' || schema.$ref) return out
    for (const [name, s] of Object.entries(schema.properties ?? {})) {
      if (inside) out.add(name)
      nested(s, true, out)
    }
    if (schema.items) nested(schema.items, true, out)
    for (const def of Object.values(schema.$defs ?? {})) nested(def, false, out)
    return out
  }

  it('each property of an inline object has its line', () => {
    for (const { kind, schema } of KINDS as Array<{ kind: string; schema: string }>) {
      const names = nested(JSON.parse(readFileSync(join(schemas, schema), 'utf8')), false, new Set())
      for (const lang of LANGS) for (const name of names) expect(page(kind, lang), `${lang} ${kind}: ${name}`).toMatch(new RegExp(`^ +- \`${name.replace('$', '\\$')}\` \\(`, 'm'))
    }
  })

  it('a rule on a nested value says which one, and one that only has an "otherwise" does too', () => {
    const en = page('source')
    expect(en).toContain('- When `auth.provider` is `aws`:\n  - `user`: text, pattern')
    expect(en).not.toContain('`auth` is object')
    expect(en).toContain('- When `method` is `cloud_token`:\n    - must have `provider`\n  - Otherwise:\n    - not allowed: `provider`, `region`, `profile`')
    expect(en).toContain('- Unless `provider` is `aws`:\n    - not allowed: `region`, `profile`')
    expect(page('load')).toContain('  - When `mode` is `accumulate`:\n    - must have `key`')
    expect(page('source', 'es')).toContain('- Cuando `auth.provider` es `aws`:')
  })
})

describe('guide for AIs · pages', () => {
  it('each page has a title and a name the engine serves as a topic', () => {
    for (const path of pages) {
      const id = relative(here, path).replace(/\.md$/, '').toLowerCase()
      // The same rules as the engine's `guide` tool: lowercase, digits, _ / -, up to two folders deep.
      expect(/^[a-z0-9][a-z0-9_/-]{0,100}$/.test(id), id).toBe(true)
      expect(id.split('/').length, id).toBeLessThanOrEqual(3)
      expect(readFileSync(path, 'utf8').split('\n').some((l) => l.startsWith('# ')), `${id} sin título`).toBe(true)
    }
  })

  it('English and Spanish have the same pages and the same code, in the same order', () => {
    const names = (lang: string) => recipePages(lang).map((p) => relative(join(here, lang), p)).sort()
    expect(names('es')).toEqual(names('en'))
    for (const name of names('en')) {
      const code = (lang: string) => blocksOf(join(here, lang, name)).map((b) => `${b.info}\n${b.code}`)
      expect(code('es'), name).toEqual(code('en'))
    }
  })

  it('the reading that starts every conversation is short and every entry point leads to it', () => {
    for (const lang of LANGS) {
      const pickUp = join(here, lang, 'pick-up.md')
      expect(existsSync(pickUp), `${lang}/pick-up.md exists`).toBe(true)
      expect(Buffer.byteLength(readFileSync(pickUp, 'utf8')), `${lang}/pick-up.md weighs more than 3000 bytes`).toBeLessThanOrEqual(3000)
      // What the start of a conversation needs beyond the summary: note before building and where doubts go, and draw each process.
      for (const word of ['`duda`', '`figura`']) expect(readFileSync(pickUp, 'utf8'), `${lang}/pick-up.md ${word}`).toContain(word)
      const row = readFileSync(join(here, lang, 'start.md'), 'utf8').split('\n').find((l) => l.startsWith('|') && /every conversation|toda conversación/.test(l))
      expect(row, `${lang}/start.md: row for every conversation`).toBeDefined()
      expect(row).toContain('`pick-up.md`')
      expect(row).not.toContain('blueprint.md')
      expect(readFileSync(join(here, lang, 'blueprint.md'), 'utf8'), `${lang}/blueprint.md`).toContain('`pick-up.md`')
    }
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toContain('base/guide/en/pick-up.md')
  })

  it('English and Spanish have the same sections and name the same pages', () => {
    const outline = (text: string) => [...text.replace(/^```[\s\S]*?^```$/gm, '').matchAll(/^(#+) /gm)].map((m) => m[1]!.length)
    const named = (text: string) => [...new Set([...text.matchAll(/`((?:reference\/)?[a-z0-9-]+\.md)`/g)].map((m) => m[1]!))].sort()
    for (const path of recipePages('en')) {
      const name = relative(join(here, 'en'), path)
      const [en, es] = ['en', 'es'].map((lang) => readFileSync(join(here, lang, name), 'utf8')) as [string, string]
      expect(outline(es), `${name}: secciones`).toEqual(outline(en))
      expect(named(es), `${name}: páginas que nombra`).toEqual(named(en))
    }
  })

  it('the pages a recipe names exist in its language', () => {
    for (const lang of LANGS) {
      for (const path of recipePages(lang)) {
        const text = readFileSync(path, 'utf8')
        for (const m of text.matchAll(/`((?:reference\/)?[a-z0-9-]+\.md)`/g)) {
          expect(existsSync(join(here, lang, m[1]!)), `${relative(here, path)} nombra ${m[1]}`).toBe(true)
        }
      }
    }
  })
})

describe('guide for AIs · each example is true', () => {
  it('every code block of a recipe says what it is: an app/ file or a known fragment', () => {
    for (const b of allBlocks) {
      const lang = b.info.split(/\s+/)[0]
      if (['sh', 'text', ''].includes(lang ?? '')) continue
      expect(Boolean(b.file) !== Boolean(b.fragment), `${b.page}: \`\`\`${b.info}`).toBe(true)
      if (b.file) expect(b.file.startsWith('app/'), `${b.page}: ${b.file} no está en app/`).toBe(true)
      if (b.fragment) expect(Object.keys(FRAGMENTS), `${b.page}: fragmento ${b.fragment}`).toContain(b.fragment)
    }
  })

  it('each atom of the recipes passes its schema, its id is its file name and its $schema points to its schema', () => {
    let atoms = 0
    for (const b of allBlocks.filter((x) => x.file?.endsWith('.json'))) {
      const value = JSON.parse(b.code)
      const found = kindOf(b.file!)
      if (!found) {
        if (/^app\/messages\/[a-z]{2,3}(-[A-Za-z0-9]{2,8})*\.json$/.test(b.file!)) expect(flatMessages(value), b.file).toBe(true)
        else if (/^app\/field-types\/[^/]+\/messages\.json$/.test(b.file!)) expect(Object.values(value).every(flatMessages), b.file).toBe(true)
        else throw new Error(`${b.page}: ${b.file} no es un archivo que la app lea`)
        continue
      }
      atoms += 1
      const validate = validator(`${found.kind}.schema.json`)
      expect(validate(value), `${b.page} ${b.file}: ${JSON.stringify(validate.errors)}`).toBe(true)
      if (found.kind === 'app') expect(value.id).toMatch(/^[a-z][a-z0-9_]*$/)
      else expect(value.id, b.file).toBe(`app.${found.name}`)
      const hint = resolve(root, dirname(b.file!), value.$schema)
      expect(hint, `${b.file}: $schema`).toBe(join(schemas, `${found.kind}.schema.json`))
      if (value.sql_file) {
        const sql = `${dirname(b.file!)}/${value.sql_file}`
        expect(allBlocks.some((x) => x.lang === b.lang && x.file === sql), `${b.file}: falta ${sql} en la guía`).toBe(true)
      }
    }
    expect(atoms).toBeGreaterThan(0)
  })

  it('each fragment passes the part of the schema it claims to be', () => {
    for (const b of allBlocks.filter((x) => x.fragment)) {
      const result = FRAGMENTS[b.fragment!]!(JSON.parse(b.code))
      expect(result.ok, `${b.page} (${b.fragment}): ${JSON.stringify(result.errors)}\n${b.code}`).toBe(true)
    }
  })

  it("in the layout examples no block overlaps and no gap is left, and the minimum heights are the schema's", () => {
    type Box = { block: string; x: number; y: number; width: number; height: number; hidden?: boolean }
    let layouts = 0
    for (const b of allBlocks.filter((x) => x.fragment === 'screen-part')) {
      for (const boxes of Object.values((JSON.parse(b.code).layout ?? {}) as Record<string, Box[]>)) {
        layouts += 1
        boxes.forEach((one, i) => {
          for (const other of boxes.slice(i + 1)) {
            const over = one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height
            expect(over, `${b.page}: ${one.block} y ${other.block} se enciman`).toBe(false)
          }
        })
        const shown = boxes.filter((x) => !x.hidden)
        const bottom = Math.max(...shown.map((x) => x.y + x.height))
        for (let y = 0; y < bottom; y += 1) expect(shown.some((x) => x.y <= y && y < x.y + x.height), `${b.page}: la fila ${y} queda vacía`).toBe(true)
      }
    }
    expect(layouts).toBe(LANGS.length)
    const said = JSON.parse(readFileSync(join(schemas, 'screen.schema.json'), 'utf8'))
    expect(JSON.stringify(said)).toContain('2 for a field, 4 for file and location, 5 for photo, video and audio and 6 for a detail')
    const prose = (lang: string) => readFileSync(join(here, lang, 'home-and-brand.md'), 'utf8').replace(/\s+/g, ' ')
    expect(prose('en')).toContain('2 a field, 4 a `file` or a `location`, 5 a `photo`, `video` or `audio`, 6 a detail')
    expect(prose('es')).toContain('2 un campo, 4 un `file` o una `location`, 5 un `photo`, `video` o `audio`, 6 un detalle')
  })

  it('what the guide reads from ctx.selection is what the engine sends: { screen, records } (functions.yaml)', () => {
    const sent = ['screen', 'records']
    for (const page of pages) {
      const text = readFileSync(page, 'utf8')
      for (const m of text.matchAll(/ctx\.selection\.(\w+)/g)) expect(sent, `${relative(here, page)}: ctx.selection.${m[1]}`).toContain(m[1])
      for (const m of text.matchAll(/`ctx\.selection`[^\n]*?`\{ ([^}]*) \}`/g)) {
        expect(m[1]!.split(',').map((k) => k.trim()), `${relative(here, page)}: ${m[0]}`).toEqual(sent)
      }
    }
  })

  it("what the guide says about the tracking period is the engine's rule (tracking.yaml)", () => {
    const say = {
      es: ['plazo **en vigor**', 'recorrido que sigue abierto', '«Rastreo», una pantalla del motor', 'alargar el plazo entra solo',
        'sigue el plazo que ya había aceptado', 'con `aliases` conserva el sí', 'retira el sí'],
      en: ['period **in force**', 'route that is still open', '"Tracking", an engine screen', 'lengthening the period takes effect by itself',
        'the period they already accepted stays in force', 'with `aliases` keeps the yes', 'withdraws the yes'],
    }
    const never = { es: ['si cambias alguno, se vuelve a pedir', 'apagar el rastreo el dueño'], en: ['if you change any of them, it is asked again', 'the owner switched tracking off'] }
    for (const lang of LANGS as (keyof typeof say)[]) {
      const text = readFileSync(join(here, lang, 'tracking.md'), 'utf8').replace(/\n\s*/g, ' ')
      for (const s of say[lang]) expect(text, `${lang}: ${s}`).toContain(s)
      for (const s of never[lang]) expect(text, `${lang}: ${s}`).not.toContain(s)
    }
  })

  it('a button action in the recipes declares no input, or its input admits null (a button sends no input)', () => {
    for (const b of allBlocks.filter((x) => /^app\/functions\/[^/]+\/function\.json$/.test(x.file ?? ''))) {
      const atom = JSON.parse(b.code)
      if (!atom.triggers?.buttons?.length || atom.input === undefined) continue
      expect(([] as unknown[]).concat(atom.input.type ?? 'null'), `${b.page} ${b.file}`).toContain('null')
    }
  })

  it('together, the recipes form an app that passes the types and packages, without touching base/ or the root', () => {
    // A folder like an app's: the base as is, the template root and, in app/, each file of the recipes.
    const dir = join(tmp, 'recipes')
    cpSync(join(root, 'base'), join(dir, 'base'), { recursive: true, filter: (src) => !src.includes(`${join('base', 'node_modules')}`) })
    for (const file of ['package.json', 'tsconfig.json']) cpSync(join(root, file), join(dir, file))
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))
    mkdirSync(join(dir, 'app'), { recursive: true })
    cpSync(join(root, 'app', 'package.json'), join(dir, 'app', 'package.json'))

    const written = new Map<string, string>()
    for (const b of allBlocks.filter((x) => x.file && x.lang === 'en')) {
      const previous = written.get(b.file!)
      // Two recipes may show the same file, but then identical.
      expect(previous === undefined || previous === b.code, `${b.file} aparece distinto en dos recetas`).toBe(true)
      written.set(b.file!, b.code)
      mkdirSync(join(dir, dirname(b.file!)), { recursive: true })
      writeFileSync(join(dir, b.file!), b.code)
    }

    // The libraries a recipe installs (`npm install <lib> -w app`) are not downloaded here: they are put in
    // app/node_modules as empty packages, so it shows that the recipe's code imports them and packages from app/.
    const installed = new Set(allBlocks.flatMap((b) => [...b.code.matchAll(/npm install (\S+) -w app/g)].map((m) => m[1]!)))
    for (const lib of installed) {
      for (const b of allBlocks.filter((x) => x.file?.endsWith('.tsx'))) {
        for (const m of b.code.matchAll(/from '([^']+)'/g)) {
          const spec = m[1]!
          if (spec !== lib && !spec.startsWith(`${lib}/`)) continue
          const where = join(dir, 'app', 'node_modules', spec)
          mkdirSync(where, { recursive: true })
          writeFileSync(join(dir, 'app', 'node_modules', lib, 'package.json'), JSON.stringify({ name: lib, version: '0.0.0', type: 'module' }))
          writeFileSync(join(where, 'index.js'), 'export default class Stub { destroy() {} }\n')
          writeFileSync(join(where, 'index.d.ts'), 'declare const stub: any\nexport default stub\n')
        }
      }
    }

    const before = readFileSync(join(dir, 'package.json'), 'utf8')
    const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
    const types = spawnSync(process.execPath, [tsc, '--noEmit', '-p', join(dir, 'tsconfig.json')], { cwd: dir, encoding: 'utf8', timeout: 150_000 })
    expect(types.status, `${types.stdout}\n${types.stderr}`).toBe(0)

    const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
    const built = spawnSync(process.execPath, [vite, 'build', '--config', 'base/vite.config.ts', '--logLevel', 'warn'], { cwd: dir, encoding: 'utf8', timeout: 150_000, env: { ...process.env, VILLAPPS_EXAMPLE: '', NODE_ENV: 'production' } })
    expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0)
    expect(readFileSync(join(dir, 'package.json'), 'utf8')).toBe(before)
  }, 300_000)
})
