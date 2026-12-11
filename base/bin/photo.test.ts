import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { main, makePhoto, pageFingerprint, PhotoError } from './photo.mjs'

// renameSync wrapped so the folder swap can be made to fail; by default it does the real thing.
vi.mock('node:fs', async (orig) => {
  const m = await orig<typeof import('node:fs')>()
  return { ...m, renameSync: vi.fn(m.renameSync) }
})

const here = dirname(fileURLToPath(import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'villapps-photo-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))
afterEach(() => vi.restoreAllMocks())

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir, stdio: 'pipe' })

/** A git repository with a minimal `app/` and `base/`, already committed. */
function repo(name: string): string {
  const dir = mkdtempSync(join(tmp, `${name}-`))
  git(dir, 'init', '-q')
  mkdirSync(join(dir, 'app', 'screens'), { recursive: true })
  mkdirSync(join(dir, 'base'), { recursive: true })
  writeFileSync(join(dir, 'app', 'app.json'), JSON.stringify({ id: 'mi_app', api_version: '1.0' }))
  writeFileSync(join(dir, 'app', 'screens', 'inicio.json'), '{"a":1}\n')
  writeFileSync(join(dir, 'base', 'manifest.json'), JSON.stringify({ version: '2.5.0', algorithm: 'sha256', files: {} }))
  writeFileSync(join(dir, 'base', 'package.json'), '{"version":"2.5.0"}\n')
  writeFileSync(join(dir, '.gitignore'), 'dist/\n.villapps/\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'inicio')
  return dir
}

/** A "build" that leaves a page without running vite. */
const goodBuild = (root: string) => {
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true })
  writeFileSync(join(root, 'dist', 'index.html'), '<html></html>')
  writeFileSync(join(root, 'dist', 'assets', 'a.js'), 'console.log(1)')
}

const es = { LANG: 'es_MX.UTF-8' }
const schemasDirs = [join(here, '..', 'schemas'), join(here, '..', 'sdk', 'schemas')]
function manifestValidator() {
  // The manifest schema puts `required` on a key it does not declare in `properties`: strictRequired rejects it.
  const ajv = new Ajv2020({ strict: true, strictRequired: false, allErrors: true, allowUnionTypes: true })
  addFormats(ajv)
  for (const d of schemasDirs) for (const f of readdirSync(d).filter((x) => x.endsWith('.schema.json'))) {
    const s = JSON.parse(readFileSync(join(d, f), 'utf8'))
    if (!ajv.getSchema(s.$id)) ajv.addSchema(s)
  }
  return ajv.getSchema('https://villapps.com/contract/v1/schemas/system-manifest.schema.json')!
}

describe('photo · a valid photo', () => {
  it('leaves the folder with app/, base/, dist/ and a manifest that meets the schema, and the final JSON', () => {
    const dir = repo('valida')
    const out = join(tmp, 'salida-valida')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(main(['--version', '1.2.0', '--out', out], dir, { build: goodBuild })).toBe(0)
    const line = JSON.parse(log.mock.calls.at(-1)![0] as string)
    expect(Object.keys(line)).toEqual(['folder', 'system', 'version', 'files', 'page'])
    expect(line).toMatchObject({ folder: out, system: 'mi_app', version: '1.2.0', files: 6 })

    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
    const validate = manifestValidator()
    expect(validate(manifest), JSON.stringify(validate.errors)).toBe(true)
    expect(manifest).toMatchObject({ system: 'mi_app', version: '1.2.0', template_version: '2.5.0', api_version: '1.0', algorithm: 'sha256' })
    expect(Object.keys(manifest.files)).toEqual([
      'app/app.json', 'app/screens/inicio.json', 'base/manifest.json', 'base/package.json', 'dist/assets/a.js', 'dist/index.html',
    ])
    for (const [rel, hash] of Object.entries<string>(manifest.files)) expect(sha(readFileSync(join(out, rel)))).toBe(hash)
    // the photo carries nothing but what is listed and its manifest
    expect(readdirSync(out).sort()).toEqual(['app', 'base', 'dist', 'manifest.json'])
    expect(line.page).toBe(pageFingerprint([
      { rel: 'index.html', size: 13, bytes: Buffer.from('<html></html>') },
      { rel: 'assets/a.js', size: 14, bytes: Buffer.from('console.log(1)') },
    ]))
  })

  it('without --out it uses .villapps/photos/<version>/ and replaces a previous photo of that version', () => {
    const dir = repo('defecto')
    const a = makePhoto({ root: dir, version: '0.1.0', build: goodBuild })
    expect(a.folder).toBe(join(dir, '.villapps', 'photos', '0.1.0'))
    writeFileSync(join(a.folder, 'app', 'resto.txt'), 'x')
    const b = makePhoto({ root: dir, version: '0.1.0', build: goodBuild })
    expect(existsSync(join(b.folder, 'app', 'resto.txt'))).toBe(false)
    expect(readdirSync(join(dir, '.villapps', 'photos'))).toEqual(['0.1.0'])
  })

  it('ignores what is untracked outside app/ and base/, and the photo carries no ignored files of app/', () => {
    const dir = repo('ignora')
    writeFileSync(join(dir, 'notas.txt'), 'x')
    mkdirSync(join(dir, 'app', 'node_modules'), { recursive: true })
    writeFileSync(join(dir, '.gitignore'), 'dist/\n.villapps/\nnode_modules/\n')
    git(dir, 'commit', '-q', '-am', 'ignora')
    writeFileSync(join(dir, 'app', 'node_modules', 'x.js'), '1')
    const r = makePhoto({ root: dir, version: '1.0.0', build: goodBuild })
    expect(existsSync(join(r.folder, 'app', 'node_modules'))).toBe(false)
    expect(existsSync(join(r.folder, 'notas.txt'))).toBe(false)
  })
})

describe('photo · fingerprint of the page', () => {
  it('is the sha256 of path, 0, little-endian u64 size and sha256 of the file, with the paths sorted', () => {
    const a = Buffer.from('aa'), b = Buffer.from('b')
    const size = (n: number) => { const x = Buffer.alloc(8); x.writeBigUInt64LE(BigInt(n)); return x }
    const h = createHash('sha256')
    for (const [rel, bytes] of [['a.txt', a], ['z/b.txt', b]] as const) {
      h.update(Buffer.concat([Buffer.from(rel), Buffer.from([0]), size(bytes.length), createHash('sha256').update(bytes).digest()]))
    }
    const entries = [{ rel: 'z/b.txt', size: 1, bytes: b }, { rel: 'a.txt', size: 2, bytes: a }]
    expect(pageFingerprint(entries)).toBe(h.digest('hex'))
  })
})

/** That nothing is left: neither the folder nor a half-built one next to it. */
function nothingLeft(out: string) {
  expect(existsSync(out)).toBe(false)
  const parent = dirname(out)
  if (existsSync(parent)) expect(readdirSync(parent).filter((n) => n.includes(out.slice(parent.length + 1)))).toEqual([])
}

describe('photo · failures: they say what is missing, exit with 1 and leave no folder', () => {
  const run = (dir: string, argv: string[], build = goodBuild) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const code = main(argv, dir, { build })
    return { code, stderr: err.mock.calls.map((c) => c[0]).join('\n'), stdout: log.mock.calls.length }
  }
  const withEs = <T,>(fn: () => T): T => {
    const old = { LC_ALL: process.env.LC_ALL, LANG: process.env.LANG }
    process.env.LC_ALL = es.LANG
    try { return fn() } finally { for (const [k, v] of Object.entries(old)) v === undefined ? delete process.env[k] : (process.env[k] = v) }
  }

  it.each(['1.2', 'v1.0.0', '', '01.0.0', '1.0.0 x'])('invalid version "%s"', (v) => {
    const dir = repo('version')
    const out = join(tmp, `out-version-${v.length}`)
    const r = withEs(() => run(dir, ['--version', v, '--out', out]))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('no es válida')
    expect(r.stdout).toBe(0)
    nothingLeft(out)
  })

  it('without --version it asks for it', () => {
    const r = withEs(() => run(repo('sinversion'), []))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('--version')
  })

  it('uncommitted changes in app/ (modified or new) or in base/', () => {
    for (const [i, cambio] of [
      (d: string) => writeFileSync(join(d, 'app', 'screens', 'inicio.json'), '{"a":2}\n'),
      (d: string) => writeFileSync(join(d, 'app', 'screens', 'nueva.json'), '{}'),
      (d: string) => writeFileSync(join(d, 'base', 'package.json'), '{"version":"9.9.9"}'),
    ].entries()) {
      const dir = repo(`sucio${i}`)
      cambio(dir)
      const out = join(tmp, `out-sucio-${i}`)
      let built = false
      const r = withEs(() => run(dir, ['--version', '1.0.0', '--out', out], (root) => { built = true; goodBuild(root) }))
      expect(r.code).toBe(1)
      expect(r.stderr).toMatch(/sin guardar/)
      expect(r.stderr).toMatch(/app\/|base\//)
      expect(built).toBe(false)
      nothingLeft(out)
    }
  })

  it('without dist/index.html after building', () => {
    const dir = repo('sinindex')
    const out = join(tmp, 'out-sinindex')
    const r = withEs(() => run(dir, ['--version', '1.0.0', '--out', out], (root) => { mkdirSync(join(root, 'dist')); writeFileSync(join(root, 'dist', 'otro.html'), 'x') }))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('dist/index.html')
    nothingLeft(out)
  })

  it('a dist/ from a previous build does not count if the new build leaves no index.html', () => {
    const dir = repo('restos')
    makePhoto({ root: dir, version: '1.0.0', build: goodBuild })
    const out = join(tmp, 'out-restos')
    const r = withEs(() => run(dir, ['--version', '1.0.1', '--out', out], () => {}))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('dist/index.html')
    nothingLeft(out)
  })

  it('a symbolic link in dist/ is rejected and nothing is left', () => {
    const dir = repo('enlace')
    const out = join(tmp, 'out-enlace')
    const r = withEs(() => run(dir, ['--version', '1.0.0', '--out', out], (root) => { goodBuild(root); symlinkSync('/etc/hosts', join(root, 'dist', 'x')) }))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('enlace')
    nothingLeft(out)
  })

  it('if the build fails, no folder is left and a previous photo at the same path stays intact', () => {
    const dir = repo('buildmal')
    const prev = makePhoto({ root: dir, version: '1.0.0', build: goodBuild })
    const before = readFileSync(join(prev.folder, 'manifest.json'), 'utf8')
    const r = withEs(() => run(dir, ['--version', '1.0.0'], () => { throw new PhotoError('build roto') }))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('build roto')
    expect(readFileSync(join(prev.folder, 'manifest.json'), 'utf8')).toBe(before)
    expect(readdirSync(join(dir, '.villapps', 'photos'))).toEqual(['1.0.0'])
  })

  it('--out with a foreign folder: exits with 1 and does not touch the file', () => {
    const dir = repo('ajena')
    const out = join(tmp, 'out-ajena')
    mkdirSync(out)
    writeFileSync(join(out, 'mio.txt'), 'importante')
    let built = false
    const r = withEs(() => run(dir, ['--version', '1.0.0', '--out', out], (root) => { built = true; goodBuild(root) }))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain(out)
    expect(built).toBe(false)
    expect(readdirSync(out)).toEqual(['mio.txt'])
    expect(readFileSync(join(out, 'mio.txt'), 'utf8')).toBe('importante')
  })

  it('--out . (the repo root) is rejected and the repo stays whole', () => {
    const dir = repo('punto')
    const cwd = process.cwd()
    process.chdir(dir)
    try {
      const r = withEs(() => run(dir, ['--version', '1.0.0', '--out', '.']))
      expect(r.code).toBe(1)
      expect(r.stderr).toContain('no es una foto anterior')
    } finally { process.chdir(cwd) }
    expect(existsSync(join(dir, '.git'))).toBe(true)
    expect(readFileSync(join(dir, 'app', 'screens', 'inicio.json'), 'utf8')).toBe('{"a":1}\n')
    expect(git(dir, 'status', '--porcelain').toString()).toBe('')
  })

  it('a previous photo at --out is replaced by the new one', () => {
    const dir = repo('reemplazo')
    const out = join(tmp, 'out-reemplazo')
    makePhoto({ root: dir, version: '1.0.0', out, build: goodBuild })
    const b = makePhoto({ root: dir, version: '1.1.0', out, build: goodBuild })
    expect(JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).version).toBe('1.1.0')
    expect(b.folder).toBe(out)
    expect(readdirSync(tmp).filter((n) => n.startsWith('out-reemplazo.'))).toEqual([])
  })

  it('if the folder swap fails, the previous photo goes back to its place', () => {
    const dir = repo('swap')
    const out = join(tmp, 'out-swap')
    makePhoto({ root: dir, version: '1.0.0', out, build: goodBuild })
    const before = readFileSync(join(out, 'manifest.json'), 'utf8')
    // The second rename (the new photo into place) fails; the first (setting the old one aside) and the return work.
    const real = vi.mocked(renameSync).getMockImplementation()!
    let calls = 0
    vi.mocked(renameSync).mockImplementation((a, b) => {
      if (++calls === 2) throw new Error('disco lleno')
      return real(a, b)
    })
    try {
      expect(() => makePhoto({ root: dir, version: '1.1.0', out, build: goodBuild })).toThrow('disco lleno')
    } finally { vi.mocked(renameSync).mockImplementation(real) }
    expect(readFileSync(join(out, 'manifest.json'), 'utf8')).toBe(before)
    expect(readdirSync(tmp).filter((n) => n.startsWith('out-swap.'))).toEqual([])
  })

  it('a build that modifies a file git tracks in app/: exits with 1 and leaves no folder', () => {
    const dir = repo('buildtoca')
    const out = join(tmp, 'out-buildtoca')
    const r = withEs(() => run(dir, ['--version', '1.0.0', '--out', out], (root) => { goodBuild(root); writeFileSync(join(root, 'app', 'screens', 'inicio.json'), '{"a":99}\n') }))
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('app/screens/inicio.json')
    expect(r.stderr).toMatch(/El build cambió/)
    nothingLeft(out)
  })
})
