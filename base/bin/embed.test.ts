// @vitest-environment node

import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { afterAll, describe, expect, it } from 'vitest'

// The real embedded build (`vite.embed.config.ts`): a single module and a single stylesheet, with nothing from outside.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-embed-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

function write(path: string, content: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function viteBuild(cwd: string, out: string, example: boolean) {
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const built = spawnSync(process.execPath, [vite, 'build', '--config', 'base/vite.embed.config.ts', '--outDir', out, '--logLevel', 'warn'], { cwd, encoding: 'utf8', timeout: 100_000, env: { ...process.env, VILLAPPS_EXAMPLE: example ? '1' : '', NODE_ENV: 'production' } })
  expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0)
  expect(readdirSync(out).sort()).toEqual(['embed.css', 'embed.js'])
  return { js: readFileSync(join(out, 'embed.js'), 'utf8'), css: readFileSync(join(out, 'embed.css'), 'utf8'), output: built.stdout + built.stderr }
}

/** What a module imports (static or lazy) and exports, according to a real parser. */
async function shape(file: string) {
  const { metafile } = await build({ entryPoints: [file], bundle: true, format: 'esm', write: false, metafile: true, logLevel: 'silent', external: ['*'] })
  const [output] = Object.values(metafile.outputs)
  return { imports: output!.imports.map((i) => i.path), exports: output!.exports.sort() }
}

describe('the embedded build', () => {
  it('the example: a single module that exports `mount`, with no other chunk, and weighs less than 3 MiB', async () => {
    const out = join(tmp, 'example')
    const { js, css } = viteBuild(root, out, true)
    expect(await shape(join(out, 'embed.js'))).toEqual({ imports: [], exports: ['EMBED_VERSION', 'mount'] })
    expect(js).not.toMatch(/\bimport\s*\(|\bimport\.meta\b|process\.env|__vitePreload/)
    expect(Buffer.byteLength(js)).toBeLessThan(3 * 1024 * 1024)
    expect(css).toContain('.villapps-embed')
    expect(css).not.toMatch(/url\((?!["']?data:)|@import/)
    const module = (await import(/* @vite-ignore */ pathToFileURL(join(out, 'embed.js')).href)) as { mount: unknown; EMBED_VERSION: unknown }
    expect(module.EMBED_VERSION).toBe(1)
    expect(module.mount).toBeTypeOf('function')
  }, 120_000)

  it('an app of its own: its images and styles go inside, and a piece that cannot run there does not take the others down', async () => {
    const dir = join(tmp, 'own')
    mkdirSync(dir)
    cpSync(join(root, 'base'), join(dir, 'base'), { recursive: true, filter: (src) => !src.includes(join('base', 'node_modules')) && !src.endsWith('dist') })
    for (const file of ['package.json', 'tsconfig.json']) cpSync(join(root, file), join(dir, file))
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))
    const app = join(dir, 'app')
    write(join(app, 'app.json'), JSON.stringify({ kind: 'app', id: 'own', title: 'Own', language: 'en', api_version: '1.0' }))
    write(join(app, 'screens', 'photo', 'photo.png'), PNG)
    write(join(app, 'screens', 'photo', 'photo.css'), '.photo { background: url(./photo.png) }')
    write(join(app, 'screens', 'photo', 'View.tsx'), "import photo from './photo.png'\nimport './photo.css'\nexport default function View() { return <img src={photo} alt=\"PHOTO_MARKER_8D\" /> }\n")
    // Fails on import: in an opaque origin, `localStorage` throws.
    write(join(app, 'screens', 'stored', 'View.tsx'), "const at = (() => { throw new Error('STORED_MARKER_8D') })()\nexport default function View() { return <p>{String(at)}</p> }\n")
    write(join(app, 'screens', 'worker', 'worker.ts'), 'postMessage(1)\n')
    write(join(app, 'screens', 'worker', 'View.tsx'), "export default function View() { const w = new Worker(new URL('./worker.ts', import.meta.url)); return <p>WORKER_MARKER_8D {String(w)}</p> }\n")
    write(join(app, 'screens', 'notes', 'Panel.tsx'), "import type { PanelProps } from '@villapps/base'\nexport default function Panel({ selection }: PanelProps) { return <p>PANEL_MARKER_8D {selection.ids.length}</p> }\n")
    write(join(app, 'screens', 'sales', 'report.ts'), "import { defineReport } from '@villapps/base'\nexport default defineReport({ indicators: [{ query: 'app.q', label: 'REPORT_MARKER_8D', column: 'x', aggregate: 'sum' }] })\n")
    const out = join(dir, 'out')
    const { js, css, output } = viteBuild(dir, out, false)
    for (const marker of ['PHOTO_MARKER_8D', 'STORED_MARKER_8D', 'WORKER_MARKER_8D', 'PANEL_MARKER_8D', 'REPORT_MARKER_8D']) expect(js).toContain(marker)
    expect(js).toContain('data:image/png;base64,')
    expect(css).toMatch(/\.photo\{background:url\(["']?data:image\/png/)
    expect(output).toContain('cannot be part of the embedded page')
    expect((await shape(join(out, 'embed.js'))).imports).toEqual([])
    const module = (await import(/* @vite-ignore */ pathToFileURL(join(out, 'embed.js')).href)) as { mount: unknown }
    expect(module.mount).toBeTypeOf('function')
  }, 120_000)
})
