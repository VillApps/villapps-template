// `npm run publish`: builds the app's page (`vite build`, which leaves `dist/`), the embedded one that the phone opens
// (`dist/embed/`; if that one fails it says so and carries on) and asks the engine to take that
// copy to store it and serve it to the guests (`POST /v1/apps/{app}/page`, through the control channel). The engine reads
// `dist/` itself inside the folder the person approved: this command sends it no paths or files.
// Options: --no-build (uses the `dist/` that is already there).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { request } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from './entry.mjs'
import { hasOwnApp } from './app-dir.mjs'
import { engineHome, say } from './engine.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')

/** The name this command introduces itself to the engine with (it only shows in the log). */
export const CLIENT_NAME = 'npm-run-publish'

export function parseArgs(argv) {
  const out = { build: true }
  for (const arg of argv) {
    if (arg === '--no-build') out.build = false
    else throw new Error(`Opción desconocida / unknown option: ${arg}`)
  }
  return out
}

/** The engine folder as the engine names it for the Windows pipe: Rust's `std::fs::canonicalize` (in the engine's
 * `pipe_name`), which on Windows returns the "verbatim" path with the real capitalization of each segment: `\\?\C:\…` and,
 * in a network folder, `\\?\UNC\server\share\…`. `realpathSync.native` makes the same system call
 * (`GetFinalPathNameByHandle`) but libuv strips the prefix (`\\?\` and `\\?\UNC\` → `\\`); here it is put back. If the folder
 * does not exist yet, the engine keeps the path as it received it, and so does this function. `realpath` is injected to
 * test it without Windows. */
export function windowsEngineHome(base, { realpath = realpathSync.native } = {}) {
  let real
  try {
    real = realpath(base)
  } catch {
    return base
  }
  if (real.startsWith('\\\\?\\')) return real
  if (real.startsWith('\\\\')) return `\\\\?\\UNC\\${real.slice(2)}`
  if (/^[A-Za-z]:[\\/]/.test(real)) return `\\\\?\\${real}`
  return real
}

/** The name of the engine's pipe for that folder: `\\.\pipe\villapps-engine-` + the first 16 hex digits of the SHA-256 of the path. */
export function windowsPipeName(home, options) {
  return `\\\\.\\pipe\\villapps-engine-${createHash('sha256').update(windowsEngineHome(home, options)).digest('hex').slice(0, 16)}`
}

/** Where the control channel listens: the socket of the engine folder (Mac and Linux) or its pipe (Windows). */
/**
 * Whether the folder the engine has for the app is the one of this copy. On Windows the engine gives it with the literal
 * path prefix (`\\?\C:\…` or `\\?\UNC\server\…`) and without distinguishing case; here the prefix of both is removed and
 * they are compared case-insensitively. If one does not exist, it is not the same. `platform` and `realpath` are injected to test it.
 */
export function isSameFolder(engineFolder, appRoot, { platform = process.platform, realpath = realpathSync.native } = {}) {
  let a, b
  try {
    a = realpath(engineFolder)
    b = realpath(appRoot)
  } catch {
    return false
  }
  if (platform !== 'win32') return a === b
  const plain = (p) => {
    let q = String(p).replace(/\//g, '\\')
    if (q.startsWith('\\\\?\\UNC\\')) q = '\\\\' + q.slice(8)
    else if (q.startsWith('\\\\?\\')) q = q.slice(4)
    return q.replace(/\\+$/, '').toLowerCase()
  }
  return plain(a) === plain(b)
}

export function controlChannel({ env = process.env, platform = process.platform, home, realpath } = {}) {
  const base = home ?? engineHome({ env, platform })
  if (platform === 'win32') return windowsPipeName(base, realpath ? { realpath } : undefined)
  return join(base, 'run', 'engine.sock')
}

/** A JSON call to the control channel. Returns `{ status, body }`; if the engine does not answer, it throws `unreachable`. */
export function callEngine(socketPath, method, path, body) {
  return new Promise((ok, fail) => {
    const payload = body === undefined ? null : JSON.stringify(body)
    const req = request(
      {
        socketPath,
        method,
        path,
        headers: { 'VillApps-Client': CLIENT_NAME, Accept: 'application/json', ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}) },
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let parsed = null
          try {
            parsed = text ? JSON.parse(text) : null
          } catch {
            parsed = null
          }
          ok({ status: res.statusCode ?? 0, body: parsed })
        })
      },
    )
    req.on('error', (error) => fail(Object.assign(new Error(error.message), { code: 'unreachable' })))
    if (payload) req.write(payload)
    req.end()
  })
}

/** The contract's error in words: the engine's message and, for each problem, its rule and the file if it names one. */
export function describeError(result, env = process.env) {
  const error = result.body?.error
  if (!error || typeof error.message !== 'string') return say(`El motor contestó ${result.status} sin el cuerpo de error del contrato.`, `The engine answered ${result.status} without the contract's error body.`, env)
  const lines = [error.message]
  for (const d of Array.isArray(error.details) ? error.details : []) {
    const where = [d.file, d.field].filter(Boolean).join(' · ')
    lines.push(`  - ${d.rule ?? error.code}${where ? ` (${where})` : ''}${d.message ? `: ${d.message}` : ''}`)
  }
  return lines.join('\n')
}

/** Summarizes the published copy that the engine answers with (`PageState`). */
export function describePublished(state, env = process.env) {
  const copy = state.current
  if (!copy) return say('El motor no devolvió la copia publicada.', 'The engine did not return the published copy.', env)
  const kib = Math.max(1, Math.round(copy.bytes / 1024))
  return say(
    `Página publicada (huella ${String(copy.fingerprint).slice(0, 12)}): ${copy.files} archivos, ${kib} KiB. Compartir ya puede usarla.`,
    `Page published (fingerprint ${String(copy.fingerprint).slice(0, 12)}): ${copy.files} files, ${kib} KiB. Sharing can use it now.`,
    env,
  )
}

/** Builds the page with the same Vite configuration as the dev server. */
async function build(appRoot) {
  const { build: viteBuild } = await import('vite')
  await viteBuild({ configFile: resolve(appRoot, 'base', 'vite.config.ts'), root: resolve(appRoot, 'base', 'ui'), logLevel: 'warn' })
}

/** Builds the embedded entry (`dist/embed/`): it goes after, because the page's one empties `dist/`. */
async function buildEmbed(appRoot) {
  const { build: viteBuild } = await import('vite')
  await viteBuild({ configFile: resolve(appRoot, 'base', 'vite.embed.config.ts'), root: resolve(appRoot, 'base', 'ui'), logLevel: 'warn' })
}

/** The most the engine accepts per page file. */
const PAGE_FILE_MAX_BYTES = 10 * 1024 * 1024
/** And for the whole page. */
const PAGE_TOTAL_MAX_BYTES = 50 * 1024 * 1024

/** What a folder measures. */
const folderBytes = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true }).reduce((sum, f) => (f.isFile() ? sum + statSync(join(f.parentPath, f.name)).size : sum), 0)

/** The embedded one is an extra: if it does not come out, it does not get in the page's way. Returns why it did not, or `null`. */
async function embedProblem(appRoot, embedFn, maxBytes, totalMaxBytes) {
  const folder = join(appRoot, 'dist', 'embed')
  try {
    await embedFn(appRoot)
    for (const file of ['embed.js', 'embed.css']) {
      const bytes = statSync(join(folder, file)).size
      if (bytes > maxBytes) throw new Error(`${file}: ${bytes} bytes > ${maxBytes}`)
    }
    const total = folderBytes(join(appRoot, 'dist'))
    if (total > totalMaxBytes) throw new Error(`dist/: ${total} bytes > ${totalMaxBytes}`)
    return null
  } catch (error) {
    rmSync(folder, { recursive: true, force: true })
    return error.message
  }
}

/**
 * `options`: `root` (the app's folder; by default this one), `buildFn` and `embedFn` (for the tests; with only `buildFn`
 * the embedded one is not built), `embedMaxBytes`, `embedTotalMaxBytes` and `socketPath`. Returns
 * the exit code: 0 published; 1 could not; 2 the command is misused or there is no app.
 */
export async function main(argv = process.argv.slice(2), env = process.env, options = {}) {
  const appRoot = options.root ?? root
  let args
  try {
    args = parseArgs(argv)
  } catch (error) {
    console.error(error.message)
    return 2
  }
  if (!hasOwnApp(appRoot)) {
    console.error(say('No hay app que publicar: falta app/app.json (el ejemplo de la base no se publica).', 'There is no app to publish: app/app.json is missing (the base example is not published).', env))
    return 2
  }
  let appId
  try {
    appId = JSON.parse(readFileSync(join(appRoot, 'app', 'app.json'), 'utf8')).id
    if (typeof appId !== 'string' || appId === '') throw new Error('id')
  } catch {
    console.error(say('app/app.json no se puede leer o no trae su id; corrígelo con `npm run check`.', 'app/app.json cannot be read or has no id; fix it with `npm run check`.', env))
    return 1
  }

  if (args.build) {
    console.log(say('Construyendo la página (vite build)…', 'Building the page (vite build)…', env))
    try {
      await (options.buildFn ?? build)(appRoot)
    } catch (error) {
      console.error(say(`La construcción falló: ${error.message}`, `The build failed: ${error.message}`, env))
      return 1
    }
    const embedFn = options.embedFn ?? (options.buildFn ? null : buildEmbed)
    const problem = embedFn ? await embedProblem(appRoot, embedFn, options.embedMaxBytes ?? PAGE_FILE_MAX_BYTES, options.embedTotalMaxBytes ?? PAGE_TOTAL_MAX_BYTES) : null
    if (problem !== null) {
      console.error(
        say(
          `Aviso: las pantallas propias, los reportes y los paneles no se abrirán en los celulares hasta que esto se corrija y se publique otra vez (falló la construcción incrustada: ${problem}). Lo demás se publica.`,
          `Warning: own screens, reports and panels will not open on phones until this is fixed and published again (the embedded build failed: ${problem}). Everything else is published.`,
          env,
        ),
      )
    }
  }
  if (!existsSync(join(appRoot, 'dist', 'index.html'))) {
    console.error(say('No hay dist/index.html: corre `npm run publish` sin --no-build.', 'There is no dist/index.html: run `npm run publish` without --no-build.', env))
    return 1
  }

  const socketPath = options.socketPath ?? controlChannel({ env })
  const unreachable = () => {
    console.error(say(`No pude hablar con el motor (canal ${socketPath}). Ábrelo (npm run dev lo arranca) y vuelve a intentar.`, `Could not talk to the engine (channel ${socketPath}). Start it (npm run dev starts it) and try again.`, env))
    return 1
  }
  try {
    const listed = await callEngine(socketPath, 'GET', '/v1/apps')
    if (listed.status !== 200) {
      console.error(describeError(listed, env))
      return 1
    }
    const app = (listed.body?.apps ?? []).find((a) => a.id === appId)
    if (!app) {
      console.error(say(`El motor no conoce la app «${appId}»: ábrela primero con \`npm run dev\` y que la persona la apruebe.`, `The engine does not know the app "${appId}": open it first with \`npm run dev\` and have the person approve it.`, env))
      return 1
    }
    const sameFolder = isSameFolder(app.folder, appRoot)
    if (app.status !== 'approved' || !sameFolder) {
      console.error(
        app.status !== 'approved'
          ? say('La persona todavía no aprobó esta app en el motor; publicar espera a su aprobación.', 'The person has not approved this app in the engine yet; publishing waits for the approval.', env)
          : say(`El motor tiene la app «${appId}» en otra carpeta (${app.folder}); no publica la de esta.`, `The engine has the app "${appId}" in another folder (${app.folder}); it will not publish this one.`, env),
      )
      return 1
    }
    const published = await callEngine(socketPath, 'POST', `/v1/apps/${encodeURIComponent(appId)}/page`)
    if (published.status !== 201 && published.status !== 200) {
      console.error(describeError(published, env))
      return 1
    }
    console.log(describePublished(published.body ?? {}, env))
    return 0
  } catch (error) {
    if (error.code === 'unreachable') return unreachable()
    throw error
  }
}

if (isMain(import.meta.url)) process.exit(await main())
