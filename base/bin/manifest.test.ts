import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { hasOwnApp } from './app-dir.mjs'
import { baseFiles, computeManifest, diffManifest, main as manifestMain, serialize, sha256Of, writeManifest } from './manifest.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-manifest-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

/** A folder with git and a small `base/`, to test what goes into the manifest without touching the real one. */
function miniRepo(name: string): string {
  const dir = mkdtempSync(join(tmp, `${name}-`))
  execFileSync('git', ['init', '-q'], { cwd: dir })
  mkdirSync(join(dir, 'base', 'ui', 'src'), { recursive: true })
  writeFileSync(join(dir, 'base', 'package.json'), '{"name":"@villapps/base","version":"3.4.5"}\n')
  writeFileSync(join(dir, 'base', 'ui', 'src', 'App.tsx'), 'export {}\n')
  writeFileSync(join(dir, 'package.json'), '{}\n')
  writeFileSync(join(dir, 'package-lock.json'), '{}\n')
  return dir
}

describe('base fingerprints · what goes into the manifest', () => {
  it('lists the files of base/ that git tracks or would track, with sha256, without the manifest, without what is ignored or outside', () => {
    const dir = miniRepo('lista')
    writeFileSync(join(dir, '.gitignore'), 'node_modules/\ndist/\n*.log\n')
    mkdirSync(join(dir, 'base', 'node_modules', 'x'), { recursive: true })
    writeFileSync(join(dir, 'base', 'node_modules', 'x', 'index.js'), '1')
    mkdirSync(join(dir, 'base', 'dist'))
    writeFileSync(join(dir, 'base', 'dist', 'out.js'), '1')
    writeFileSync(join(dir, 'base', 'ui', 'debug.log'), '1')
    writeFileSync(join(dir, 'base', 'manifest.json'), '{"viejo":true}\n')
    mkdirSync(join(dir, 'app'))
    writeFileSync(join(dir, 'app', 'app.json'), '{}')
    const manifest = computeManifest(dir)
    expect(manifest.version).toBe('3.4.5')
    expect(manifest.algorithm).toBe('sha256')
    expect(Object.keys(manifest.files)).toEqual(['package.json', 'ui/src/App.tsx'])
    expect(manifest.files['ui/src/App.tsx']).toBe(sha256Of(Buffer.from('export {}\n')))
    expect(manifest.files['ui/src/App.tsx']).toMatch(/^[0-9a-f]{64}$/)
  })

  it('paths use / from base/, sorted, and the bytes are hashed as they are (also with \\r\\n)', () => {
    const dir = miniRepo('bytes')
    mkdirSync(join(dir, 'base', 'a_b'))
    writeFileSync(join(dir, 'base', 'a_b', 'z.txt'), 'uno\r\ndos\r\n')
    writeFileSync(join(dir, 'base', 'B.txt'), 'x')
    const manifest = computeManifest(dir)
    expect(Object.keys(manifest.files)).toEqual(['B.txt', 'a_b/z.txt', 'package.json', 'ui/src/App.tsx'])
    expect(manifest.files['a_b/z.txt']).toBe(sha256Of(Buffer.from('uno\r\ndos\r\n')))
    expect(baseFiles(dir)).toContain('base/a_b/z.txt')
  })

  it('writes the file with sorted keys and gives the same bytes again', () => {
    const dir = miniRepo('estable')
    expect(writeManifest(dir)).toBe(2)
    const first = readFileSync(join(dir, 'base', 'manifest.json'), 'utf8')
    expect(first).toBe(serialize(computeManifest(dir)))
    expect(JSON.parse(first)).toEqual({ version: '3.4.5', algorithm: 'sha256', files: expect.any(Object) })
    expect(Object.keys(JSON.parse(first))).toEqual(['version', 'algorithm', 'files'])
    expect(writeManifest(dir)).toBe(2)
    expect(readFileSync(join(dir, 'base', 'manifest.json'), 'utf8')).toBe(first)
    expect(diffManifest(dir).upToDate).toBe(true)
  })

  it('a dot folder or node_modules inside base/ is an error: the engine does not look at it', () => {
    const dir = miniRepo('punto')
    mkdirSync(join(dir, 'base', '.oculta'))
    writeFileSync(join(dir, 'base', '.oculta', 'x.ts'), 'x')
    expect(() => computeManifest(dir)).toThrow(/carpetas con punto/)
  })

  it('--check says which files changed, are missing or are extra, and exits with 1; also without a manifest', () => {
    const dir = miniRepo('check')
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      expect(manifestMain(['--check'], dir)).toBe(1)
      expect(diffManifest(dir).missing).toBe(true)
      writeManifest(dir)
      expect(manifestMain(['--check'], dir)).toBe(0)
      writeFileSync(join(dir, 'base', 'ui', 'src', 'App.tsx'), 'export const tocado = 1\n')
      writeFileSync(join(dir, 'base', 'nuevo.ts'), 'x')
      rmSync(join(dir, 'base', 'package.json'))
      writeFileSync(join(dir, 'base', 'package.json'), '{"version":"3.4.6"}\n')
      const d = diffManifest(dir)
      expect(d.modified.sort()).toEqual(['package.json', 'ui/src/App.tsx'])
      expect(d.extra).toEqual(['nuevo.ts'])
      expect(d.versionChanged).toBe(true)
      expect(manifestMain(['--check'], dir)).toBe(1)
    } finally {
      err.mockRestore()
      log.mockRestore()
    }
  })
})

// The manifest of the template itself: in an app made from it (with its app/app.json) the base may have been touched and
// `npm run check` reports that, not a test; here it is tested only in the template, where whoever maintains it regenerates it.
describe.skipIf(hasOwnApp(root))('base fingerprints · the manifest of the template', () => {
  it('base/manifest.json is up to date: if you changed anything in base/, run `npm run manifest`', () => {
    expect(existsSync(join(root, 'base', 'manifest.json'))).toBe(true)
    const d = diffManifest(root)
    expect(d, 'base/manifest.json está atrasado: corre `npm run manifest`').toMatchObject({ modified: [], extra: [], absent: [], versionChanged: false, upToDate: true })
  })

  it('has the shape that the engine and the template read, and does not list what is not part of the base', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'base', 'manifest.json'), 'utf8')) as { version: string; algorithm: string; files: Record<string, string> }
    expect(manifest.version).toBe(JSON.parse(readFileSync(join(root, 'base', 'package.json'), 'utf8')).version)
    expect(manifest.algorithm).toBe('sha256')
    const paths = Object.keys(manifest.files)
    expect(paths).toEqual([...paths].sort())
    for (const hash of Object.values(manifest.files)) expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(paths).not.toContain('manifest.json')
    expect(paths.filter((p) => p.startsWith('node_modules/') || p.includes('/node_modules/') || p.split('/').some((s) => s.startsWith('.') && s !== '.'))).toEqual([])
    expect(paths.some((p) => p.startsWith('base/') || p === 'package-lock.json' || p.startsWith('app/'))).toBe(false)
    for (const p of ['bin/manifest.mjs', 'public/index.ts', 'guide/README.md', 'sdk/openapi.yaml']) expect(paths).toContain(p)
  })

  it('the `npm run manifest` command exists and --check passes in the template', () => {
    const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts as Record<string, string>
    expect(scripts.manifest).toBe('node base/bin/manifest.mjs')
    const result = spawnSync(process.execPath, [join(here, 'manifest.mjs'), '--check'], { cwd: root, encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
  })
})

describe('base fingerprints · the bytes are the same on Windows', () => {
  it('.gitattributes turns off line-ending conversion in all of base/', () => {
    const out = execFileSync('git', ['check-attr', 'text', '--', 'base/ui/src/App.tsx', 'base/manifest.json', 'base/bin/manifest.mjs'], { cwd: root, encoding: 'utf8' })
    expect(out.match(/: text: unset$/gm)?.length, out).toBe(3)
  })
})
