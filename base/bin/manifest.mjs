// The fingerprints of the base: `base/manifest.json` holds the version of the base and the sha256 of each of its files.
// `villapps-engine check` recomputes them and warns about the files of `base/` that someone touched; here is what
// writes them, for whoever maintains the base (in an app made from the template it is not run: the base arrives made).
//
// Format (the same one the engine reads):
//   { "version": "<version of the base>", "algorithm": "sha256", "files": { "<path from base/, with />": "<lowercase hex>", … } }
// with the keys sorted. Every file of `base/` that git tracks (or would track: new ones that are not ignored) goes in,
// except `base/manifest.json`; `node_modules`, what is generated and what git ignores never go in.
// Line endings are fixed in `.gitattributes` (`base/** -text`) so the bytes are the same on Windows.
//
// Usage: npm run manifest            writes base/manifest.json
//        npm run manifest -- --check  exits with 1 if the file is not the current one (writes nothing)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { say } from './engine.mjs'
import { isMain } from './entry.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const templateRoot = resolve(here, '..', '..')

export const MANIFEST_PATH = 'base/manifest.json'

/** Is it a path (from the root) that git must not track in the base? Dot folders and `node_modules`. */
function hiddenSegment(path) {
  return path.split('/').slice(0, -1).some((part) => part === 'node_modules' || part.startsWith('.'))
}

/** The paths of `base/` that git tracks or would track, with `/`, sorted, without the manifest. */
export function baseFiles(root = templateRoot) {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'base'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const paths = out.split('\0').filter(Boolean)
  const seen = new Set()
  for (const path of paths) {
    if (path === MANIFEST_PATH) continue
    if (hiddenSegment(path)) throw new Error(say(`${path}: la base no lleva carpetas con punto ni node_modules (el motor no las mira).`, `${path}: the base carries no dot folders nor node_modules (the engine does not look at them).`))
    if (!/^[\x20-\x7e]+$/.test(path)) throw new Error(say(`${path}: los nombres de la base son ASCII (el orden de las claves debe ser el mismo en todo programa).`, `${path}: the names of the base are ASCII (the order of the keys must be the same in every program).`))
    seen.add(path)
  }
  return [...seen].sort()
}

export function sha256Of(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** The current manifest, computed from the files. `{ version, algorithm, files }` with the keys sorted. */
export function computeManifest(root = templateRoot) {
  const version = JSON.parse(readFileSync(join(root, 'base', 'package.json'), 'utf8')).version
  const files = {}
  for (const path of baseFiles(root)) files[path.slice('base/'.length)] = sha256Of(readFileSync(join(root, path)))
  return { version, algorithm: 'sha256', files }
}

export function serialize(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`
}

/** Writes `base/manifest.json`. Returns how many files it lists. */
export function writeManifest(root = templateRoot) {
  const manifest = computeManifest(root)
  writeFileSync(join(root, MANIFEST_PATH), serialize(manifest))
  return Object.keys(manifest.files).length
}

/** Compares the file with the current one: which files changed, are missing or are extra, and whether the version differs. */
export function diffManifest(root = templateRoot) {
  const wanted = computeManifest(root)
  let current
  try {
    current = JSON.parse(readFileSync(join(root, MANIFEST_PATH), 'utf8'))
  } catch {
    return { missing: true, modified: [], absent: [], extra: [], versionChanged: false, upToDate: false }
  }
  const have = current.files ?? {}
  const modified = Object.keys(wanted.files).filter((p) => p in have && have[p] !== wanted.files[p])
  const unlisted = Object.keys(wanted.files).filter((p) => !(p in have))
  const gone = Object.keys(have).filter((p) => !(p in wanted.files))
  const versionChanged = current.version !== wanted.version || current.algorithm !== wanted.algorithm
  const sameBytes = readFileSync(join(root, MANIFEST_PATH), 'utf8') === serialize(wanted)
  return { missing: false, modified, absent: gone, extra: unlisted, versionChanged, upToDate: sameBytes }
}

export function main(argv = process.argv.slice(2), root = templateRoot) {
  if (argv.includes('--check')) {
    const d = diffManifest(root)
    if (d.upToDate) {
      console.log(say('base/manifest.json está al día.', 'base/manifest.json is up to date.'))
      return 0
    }
    if (d.missing) console.error(say('Falta base/manifest.json (o no se puede leer). Corre: npm run manifest', 'base/manifest.json is missing (or cannot be read). Run: npm run manifest'))
    for (const p of d.modified) console.error(say(`base/${p}: cambió desde el manifest`, `base/${p}: changed since the manifest`))
    for (const p of d.extra) console.error(say(`base/${p}: no está en el manifest`, `base/${p}: is not in the manifest`))
    for (const p of d.absent) console.error(say(`base/${p}: está en el manifest y ya no existe`, `base/${p}: is in the manifest and no longer exists`))
    if (d.versionChanged) console.error(say('La versión del manifest no es la de base/package.json', 'The manifest version is not the one in base/package.json'))
    console.error(say('base/manifest.json está atrasado. Corre: npm run manifest', 'base/manifest.json is out of date. Run: npm run manifest'))
    return 1
  }
  const count = writeManifest(root)
  console.log(say(`base/manifest.json escrito: ${count} archivos.`, `base/manifest.json written: ${count} files.`))
  return 0
}

if (isMain(import.meta.url)) process.exit(main())
