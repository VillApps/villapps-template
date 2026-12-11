// `npm run photo -- --version <x.y.z> [--out <folder>]`: builds the photo of a system, the folder the engine installs as
// a read-only version. It builds the page (`npm run build`) and leaves: the files of `app/` and `base/` that git
// tracks, `dist/` and `manifest.json` (with the sha256 of each file). A photo is a commit: with uncommitted changes in
// `app/` or `base/` it is not built.
// Without `--out`, the folder is `.villapps/photos/<version>/`. The last line of stdout is a JSON:
//   { "folder", "system", "version", "files", "page" }
// `page` is the fingerprint the engine gives the page of that `dist/` (a copy of the engine's tree-copy algorithm).
// If anything fails, it exits with 1 saying what is missing and leaves no folder at all (it is built apart and moved at the end).
// With `--out` only a previous photo is replaced; a destination that is not one is refused without touching it.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { say } from './engine.mjs'
import { isMain } from './entry.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const templateRoot = resolve(here, '..', '..')

// The engine's limits: a photo carries up to 5000 files and 100 MiB.
export const MAX_FILES = 5000
export const MAX_BYTES = 100 * 1024 * 1024

const VERSION = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)([-+][0-9A-Za-z.-]+)?$/
const SYSTEM_ID = /^[a-z][a-z0-9_]{0,40}$/

/** A failure that is told to whoever builds the photo, without a stack trace. */
export class PhotoError extends Error {}

export function parseArgs(argv) {
  const out = { version: null, out: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--version' || arg === '--out') {
      const value = argv[++i]
      if (value === undefined || value.startsWith('--')) throw new PhotoError(say(`Falta el valor de ${arg}.`, `${arg} needs a value.`))
      out[arg.slice(2)] = value
    } else throw new PhotoError(say(`Opción desconocida: ${arg}`, `Unknown option: ${arg}`))
  }
  return out
}

const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))

/** The fingerprint of the page: entries by relative path (with `/`) sorted by bytes; sha256 of, per entry, the path, a 0 byte,
 * the size as a little-endian u64 and the sha256 (32 bytes) of the file. Hex. It is the one the engine computes. */
export function pageFingerprint(entries) {
  const h = createHash('sha256')
  for (const e of [...entries].sort((a, b) => byBytes(a.rel, b.rel))) {
    const size = Buffer.alloc(8)
    size.writeBigUInt64LE(BigInt(e.size))
    h.update(e.rel)
    h.update(Buffer.from([0]))
    h.update(size)
    h.update(createHash('sha256').update(e.bytes).digest())
  }
  return h.digest('hex')
}

/** The files of `dist/` (path with `/`, bytes). Rejects what the engine rejects: links and anything that is not a file. */
function readDist(root) {
  const entries = []
  const walk = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`
      if (e.isSymbolicLink()) throw new PhotoError(say(`${r} es un enlace simbólico: la página no puede llevarlos.`, `${r} is a symbolic link: the page cannot carry them.`))
      if (e.isDirectory()) walk(r)
      else if (e.isFile()) {
        const bytes = readFileSync(join(root, r))
        entries.push({ rel: r, size: bytes.length, bytes })
      } else throw new PhotoError(say(`${r} no es un archivo regular.`, `${r} is not a regular file.`))
    }
  }
  walk('dist')
  return entries
}

/** `npm run build` at the root; its output goes to stderr so that the last line of stdout is the JSON. */
export function npmBuild(root) {
  const r = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: ['ignore', 2, 2], shell: process.platform === 'win32' })
  if (r.status !== 0) throw new PhotoError(say('npm run build falló (arriba está su salida); no se armó la foto.', 'npm run build failed (its output is above); the photo was not made.'))
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
}

const PHOTO_ENTRIES = ['app', 'base', 'dist', 'manifest.json']

/** Is `folder` a previous photo? A folder with `manifest.json` whose entries are only some of app/, base/, dist/ and manifest.json. */
function isPreviousPhoto(folder) {
  if (!lstatSync(folder).isDirectory()) return false
  const names = readdirSync(folder)
  return names.includes('manifest.json') && names.every((n) => PHOTO_ENTRIES.includes(n))
}

/** The files of app/ or base/ with uncommitted changes in git (modified, new or deleted). */
function dirtyPaths(root) {
  return git(root, ['status', '--porcelain=v1', '-z', '--', 'app', 'base']).split('\0').filter(Boolean).map((l) => l.slice(3))
}

function listPaths(list) {
  return list.slice(0, 10).map((p) => `  - ${p}`).join('\n') + (list.length > 10 ? `\n  … (${list.length - 10} más / more)` : '')
}

/**
 * Builds the photo. `build(root)` is injected (by default `npm run build`). Returns `{ folder, system, version, files, page }`
 * or throws `PhotoError`; a half-built folder is never left behind.
 */
export function makePhoto({ root = templateRoot, version, out = null, build = npmBuild } = {}) {
  if (typeof version !== 'string' || !VERSION.test(version) || version.length > 64) {
    throw new PhotoError(say(`La versión «${version ?? ''}» no es válida: va como MAJOR.MINOR.PATCH (p. ej. 1.2.0), con sufijo opcional.`, `The version "${version ?? ''}" is not valid: use MAJOR.MINOR.PATCH (e.g. 1.2.0), with an optional suffix.`))
  }
  const folder = out ? (isAbsolute(out) ? out : resolve(out)) : join(root, '.villapps', 'photos', version)

  // Only a previous photo is replaced: anything else at the destination (e.g. `--out .`) is not touched.
  if (existsSync(folder) && !isPreviousPhoto(folder)) {
    throw new PhotoError(say(`${folder} ya existe y no es una foto anterior (una carpeta con manifest.json y solo app/, base/, dist/); no se toca. Elige otra carpeta con --out.`, `${folder} already exists and is not a previous photo (a folder with manifest.json and only app/, base/, dist/); it is left untouched. Pick another folder with --out.`))
  }

  // A photo is a commit: what changed in app/ or base/ without being committed would not go into it.
  const dirty = dirtyPaths(root)
  if (dirty.length) {
    const list = listPaths(dirty)
    throw new PhotoError(say(`Hay cambios sin guardar en app/ o base/; una foto es un commit. Guárdalos (git commit) y repite:\n${list}`, `There are uncommitted changes in app/ or base/; a photo is a commit. Commit them and retry:\n${list}`))
  }
  const appJson = join(root, 'app', 'app.json')
  if (!existsSync(appJson)) throw new PhotoError(say('Falta app/app.json: no hay app de la que hacer foto.', 'app/app.json is missing: there is no app to make a photo of.'))
  const app = JSON.parse(readFileSync(appJson, 'utf8'))
  if (typeof app.id !== 'string' || !SYSTEM_ID.test(app.id)) throw new PhotoError(say('app/app.json no trae un id válido.', 'app/app.json has no valid id.'))
  const templateVersion = JSON.parse(readFileSync(join(root, 'base', 'manifest.json'), 'utf8')).version

  rmSync(join(root, 'dist'), { recursive: true, force: true }) // so that the page is this build's and not a leftover
  build(root)
  // The build may rewrite files that git tracks (e.g. app/functions/<x>/main.js): the photo would no longer be the commit.
  const after = dirtyPaths(root)
  if (after.length) {
    throw new PhotoError(say(`El build cambió archivos de app/ o base/ que git lleva; una foto es un commit. Guarda su resultado (git commit) y repite:\n${listPaths(after)}`, `The build changed tracked files in app/ or base/; a photo is a commit. Commit its output and retry:\n${listPaths(after)}`))
  }
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    throw new PhotoError(say('Tras construir no existe dist/index.html: sin él la foto no se puede instalar.', 'dist/index.html does not exist after building: without it the photo cannot be installed.'))
  }

  const tracked = git(root, ['ls-files', '-z', '--', 'app', 'base']).split('\0').filter(Boolean)
  const dist = readDist(root)
  const rels = [...tracked, ...dist.map((e) => e.rel)]
  if (rels.length + 1 > MAX_FILES) throw new PhotoError(say(`La foto tendría ${rels.length} archivos; el motor admite ${MAX_FILES}.`, `The photo would have ${rels.length} files; the engine accepts ${MAX_FILES}.`))

  // It is built next to the destination and moved at the end: if anything fails nothing is left, and a previous photo is not lost
  // (it is set aside, the new one goes in and only then is the old one deleted; if the swap fails, the old one comes back).
  const staging = `${folder}.parcial-${process.pid}`
  const aside = `${folder}.anterior-${process.pid}`
  try {
    rmSync(staging, { recursive: true, force: true })
    const files = {}
    let total = 0
    for (const rel of [...rels].sort(byBytes)) {
      const src = join(root, rel)
      if (!lstatSync(src).isFile()) throw new PhotoError(say(`${rel} no es un archivo regular (los enlaces no entran en una foto).`, `${rel} is not a regular file (links cannot go in a photo).`))
      const dst = join(staging, rel)
      mkdirSync(dirname(dst), { recursive: true })
      copyFileSync(src, dst)
      const bytes = readFileSync(dst)
      total += bytes.length
      files[rel] = createHash('sha256').update(bytes).digest('hex')
    }
    if (total > MAX_BYTES) throw new PhotoError(say(`La foto pesa ${total} bytes; el motor admite ${MAX_BYTES}.`, `The photo weighs ${total} bytes; the engine accepts ${MAX_BYTES}.`))
    const manifest = { system: app.id, version, template_version: templateVersion, api_version: app.api_version, algorithm: 'sha256', files }
    writeFileSync(join(staging, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    mkdirSync(dirname(folder), { recursive: true })
    rmSync(aside, { recursive: true, force: true })
    const replacing = existsSync(folder)
    if (replacing) renameSync(folder, aside)
    try {
      renameSync(staging, folder)
    } catch (e) {
      if (replacing) renameSync(aside, folder)
      throw e
    }
    if (replacing) rmSync(aside, { recursive: true, force: true })
    return { folder, system: app.id, version, files: Object.keys(files).length, page: pageFingerprint(dist.map((e) => ({ ...e, rel: e.rel.slice('dist/'.length) }))) }
  } catch (e) {
    rmSync(staging, { recursive: true, force: true })
    throw e
  }
}

export function main(argv = process.argv.slice(2), root = templateRoot, { build = npmBuild } = {}) {
  try {
    const { version, out } = parseArgs(argv)
    if (version === null) throw new PhotoError(say('Falta --version <x.y.z>. Uso: npm run photo -- --version 1.0.0 [--out <carpeta>]', 'Missing --version <x.y.z>. Usage: npm run photo -- --version 1.0.0 [--out <folder>]'))
    const result = makePhoto({ root, version, out, build })
    console.log(JSON.stringify(result))
    return 0
  } catch (e) {
    if (!(e instanceof PhotoError) && !(e instanceof Error && ['ENOENT', 'ENOTDIR'].includes(e.code))) throw e
    console.error(e.message)
    return 1
  }
}

if (isMain(import.meta.url)) process.exit(main())
