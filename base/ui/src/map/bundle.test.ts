// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAst } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// The real build, of the example: MapLibre goes in its own chunk, with its stylesheet and its worker, and the entry point does not bring it.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const out = mkdtempSync(join(tmpdir(), 'villapps-map-'))
afterAll(() => rmSync(out, { recursive: true, force: true }))

interface Chunk {
  file: string
  isEntry?: boolean
  imports?: string[]
  dynamicImports?: string[]
  css?: string[]
  assets?: string[]
}

describe('the map in the build', () => {
  let manifest: Record<string, Chunk>
  const read = (file: string) => readFileSync(join(out, file), 'utf8')
  /** A chunk and what it brings along without anyone asking for it. */
  const statics = (key: string, seen = new Set<string>()): Set<string> => {
    if (!seen.has(key)) {
      seen.add(key)
      for (const next of manifest[key]!.imports ?? []) statics(next, seen)
    }
    return seen
  }
  const find = (end: string) => Object.keys(manifest).find((key) => key.endsWith(end))!

  beforeAll(() => {
    const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
    const built = spawnSync(process.execPath, [vite, 'build', '--config', 'base/vite.config.ts', '--outDir', out, '--emptyOutDir', '--manifest', '--logLevel', 'warn'], { cwd: root, encoding: 'utf8', timeout: 110_000, env: { ...process.env, VILLAPPS_EXAMPLE: '1', NODE_ENV: 'production' } })
    expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0)
    manifest = JSON.parse(read('.vite/manifest.json')) as Record<string, Chunk>
  }, 120_000)

  it('neither the entry point nor the location editor bring MapLibre', () => {
    const entry = Object.keys(manifest).find((key) => manifest[key]!.isEntry)!
    for (const start of [entry, find('field-types/location/Editor.tsx'), find('field-types/location/Cell.tsx')]) {
      for (const key of statics(start)) {
        expect(read(manifest[key]!.file), manifest[key]!.file).not.toMatch(/maplibregl|maplibre-gl/)
        for (const css of manifest[key]!.css ?? []) expect(read(css), css).not.toContain('maplibregl-ctrl')
      }
    }
  })

  it('its chunk, its stylesheet and its worker are files of the build, and the worker imports nothing', () => {
    const canvas = manifest[find('/map/MapCanvas.tsx')]!
    expect(read(canvas.file)).toContain('maplibregl')
    expect(canvas.css!.map(read).join('')).toContain('.maplibregl-ctrl')
    const worker = canvas.assets!.find((file) => /maplibre-gl-worker/.test(file))!
    const name = worker.split('/').at(-1)!
    expect(read(canvas.file)).toContain(name)
    const code = read(worker)
    expect(code.length).toBeGreaterThan(100_000)
    expect(parseAst(code).body.filter((node) => node.type === 'ImportDeclaration')).toEqual([])
    expect(canvas.css!.map(read).join('')).not.toMatch(/url\(["']?(https?:)?\/\//)
    // Nothing from outside to start up: no CDN.
    expect(read(canvas.file)).not.toMatch(/unpkg\.com|jsdelivr|cdnjs/)
  })
})
