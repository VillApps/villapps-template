import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { sha256Of } from './manifest.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-ownapp-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function hashTree(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) Object.assign(out, hashTree(path, `${prefix}${entry.name}/`))
    else out[`${prefix}${entry.name}`] = sha256Of(readFileSync(path))
  }
  return out
}

// Against the real packaging: an app with a view that uses a library the base does not bring (declared
// only in app/package.json and installed in the `app` workspace) and with a field type of its own is built
// without touching anything in base/ or in the root package.json. The app's own pieces are found by being in their folder.
describe('own app · a view with its own library and a field type of its own are packaged without touching the base', () => {
  it('vite builds the app: the view, its library, the field type and its texts go in; base/ and the root stay the same', () => {
    const dir = join(tmp, 'work')
    mkdirSync(dir)
    // The base and the root files, as they are (without node_modules); the root's dependencies are those of this repository.
    cpSync(join(root, 'base'), join(dir, 'base'), { recursive: true, filter: (src) => !src.includes(`${join('base', 'node_modules')}`) && !src.endsWith('dist') })
    for (const file of ['package.json', 'tsconfig.json']) cpSync(join(root, file), join(dir, file))
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))

    // The app: everything in app/, and the library installed in app/node_modules (what `npm install tiny-lib -w app` does).
    write(join(dir, 'app', 'package.json'), JSON.stringify({ name: 'villapps-app', private: true, type: 'module', dependencies: { '@villapps/base': '*', 'tiny-lib': '1.0.0' } }))
    write(join(dir, 'app', 'node_modules', 'tiny-lib', 'package.json'), JSON.stringify({ name: 'tiny-lib', version: '1.0.0', type: 'module', main: 'index.js' }))
    write(join(dir, 'app', 'node_modules', 'tiny-lib', 'index.js'), "export const hello = () => 'TINY_LIB_MARKER_7Q'\n")
    write(join(dir, 'app', 'app.json'), JSON.stringify({ kind: 'app', id: 'own', title: 'Own', language: 'en', api_version: '1.0' }))
    write(join(dir, 'app', 'messages', 'en.json'), JSON.stringify({ 'own.hello': 'OWN_MESSAGE_MARKER_7Q' }))
    write(
      join(dir, 'app', 'screens', 'chart', 'View.tsx'),
      "import { hello } from 'tiny-lib'\nimport { useT, type ViewProps } from '@villapps/base'\nexport default function Chart({ screen }: ViewProps) {\n  const t = useT()\n  return <p>OWN_VIEW_MARKER_7Q {hello()} {t('own.hello')} {String(screen.id)}</p>\n}\n",
    )
    write(join(dir, 'app', 'field-types', 'stars', 'Editor.tsx'), "import type { FieldEditorProps } from '@villapps/base'\nexport default function E({ value }: FieldEditorProps) { return <span>OWN_EDITOR_MARKER_7Q {String(value)}</span> }\n")
    write(join(dir, 'app', 'field-types', 'stars', 'Cell.tsx'), "import type { FieldCellProps } from '@villapps/base'\nexport default function C({ value }: FieldCellProps) { return <span>OWN_CELL_MARKER_7Q {String(value)}</span> }\n")
    write(join(dir, 'app', 'field-types', 'stars', 'messages.json'), JSON.stringify({ en: { 'stars.label': 'OWN_TYPE_MESSAGE_7Q' } }))
    // Badly made text files: broken JSON, `null` and a value that is not text. An own file fails in its place:
    // the packaging and the page do not go down because of them (they are skipped with a warning; the other texts show).
    write(join(dir, 'app', 'messages', 'es.json'), '{ "own.hello": "roto", ')
    write(join(dir, 'app', 'messages', 'fr.json'), 'null')
    write(join(dir, 'app', 'messages', 'pt.json'), JSON.stringify({ 'own.hello': { nested: true } }))

    const before = { base: hashTree(join(dir, 'base')), pkg: sha256Of(readFileSync(join(dir, 'package.json'))) }
    const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
    const built = spawnSync(process.execPath, [vite, 'build', '--config', 'base/vite.config.ts', '--logLevel', 'warn'], { cwd: dir, encoding: 'utf8', timeout: 100_000, env: { ...process.env, VILLAPPS_EXAMPLE: '', NODE_ENV: 'production' } })
    expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0)

    const assets = join(dir, 'dist', 'assets')
    const code = readdirSync(assets).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assets, f), 'utf8')).join('\n')
    for (const marker of ['OWN_VIEW_MARKER_7Q', 'TINY_LIB_MARKER_7Q', 'OWN_MESSAGE_MARKER_7Q', 'OWN_EDITOR_MARKER_7Q', 'OWN_CELL_MARKER_7Q', 'OWN_TYPE_MESSAGE_7Q']) {
      expect(code, `falta ${marker} en lo empaquetado`).toContain(marker)
    }
    // The base and the root package.json did not change: the app did not need to touch them.
    expect(hashTree(join(dir, 'base'))).toEqual(before.base)
    expect(sha256Of(readFileSync(join(dir, 'package.json')))).toBe(before.pkg)
  }, 120_000)
})
