// `npm run dev`: starts Vite over the base and asks the engine (`villapps-engine dev`) to bind this folder as an app,
// wait for the person's approval and open the window. Options: --port <n> (or VILLAPPS_DEV_PORT), --test-mode.
// `npm run example` (= `--example`): the same with the example of the base (`base/example/`) and, when the engine has
// done its part, it asks to load its example data (the person confirms that load on the engine's screen).
// In a bare copy of the template (without `app/app.json`) `npm run dev` says so and offers the example.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from './entry.mjs'
import { bareCopyMessage, resolveTarget } from './app-dir.mjs'
import { reportLines, syncFunctions } from './functions-build.mjs'
import { ENGINE_IS_SERVICE_RULE, engineIsService, engineNotFound, engineRoute, findEngine, say } from './engine.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')

export function parseArgs(argv, env = process.env) {
  const out = { port: Number(env.VILLAPPS_DEV_PORT) || 5173, testMode: false, example: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') out.port = Number(argv[++i])
    else if (argv[i] === '--test-mode') out.testMode = true
    else if (argv[i] === '--example') out.example = true
    else throw new Error(`Opción desconocida / unknown option: ${argv[i]}`)
  }
  if (!Number.isInteger(out.port) || out.port < 1 || out.port > 65535) throw new Error('--port must be 1-65535')
  return out
}

/** The arguments of `villapps-engine import` to load the example data (only once; the person confirms). */
export function importArgs(appId, seedFolder) {
  return ['import', '--app', appId, '--from', seedFolder, '--wait']
}

/** The arguments of `villapps-engine dev` for this folder. */
export function engineArgs(folder, origin, testMode) {
  return ['dev', folder, '--dev-origin', origin, ...(testMode ? ['--test-mode'] : [])]
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  let options
  try {
    options = parseArgs(argv, env)
  } catch (error) {
    console.error(error.message)
    return 2
  }
  const target = resolveTarget({ root, example: options.example })
  if (target.kind === 'none') {
    console.error(bareCopyMessage(say, env))
    return 2
  }
  // One engine per machine: with the service installed and its channel closed from this account, nothing is started.
  const route = engineRoute({ env, testMode: options.testMode })
  if (route.route === 'blocked') {
    console.error(`${engineIsService(env, route)} [${ENGINE_IS_SERVICE_RULE}]`)
    return 3
  }
  const engine = findEngine({ env })
  if (!engine.path) {
    console.error(engineNotFound(engine, env))
    return 1
  }
  // Vite reads this when loading its configuration: it says which app is the one being served.
  if (target.kind === 'example') process.env.VILLAPPS_EXAMPLE = '1'

  await syncAtStart(target, env)

  const { createServer } = await import('vite')
  // The port does not change by itself: the person approved that origin; another port would be another approval.
  const server = await createServer({
    configFile: resolve(root, 'base', 'vite.config.ts'),
    root: resolve(root, 'base', 'ui'),
    server: { host: '127.0.0.1', port: options.port, strictPort: true },
  })
  try {
    await server.listen()
  } catch (error) {
    console.error(say(`No pude abrir el puerto ${options.port}: ${error.message}`, `Could not open port ${options.port}: ${error.message}`, env))
    console.error(say('Libéralo, o elige otro con --port (la persona tendrá que aprobar ese origen).', 'Free it, or pick another with --port (the person will have to approve that origin).', env))
    await server.close()
    return 1
  }
  const origin = `http://127.0.0.1:${options.port}`
  console.log(say(`Servidor de desarrollo en ${origin}`, `Dev server at ${origin}`, env))

  const child = spawn(engine.path, engineArgs(target.folder, origin, options.testMode), { stdio: 'inherit', env })
  let stopping = false
  const stop = async (code) => {
    if (stopping) return
    stopping = true
    if (child.exitCode === null) child.kill()
    await server.close()
    process.exit(code)
  }
  process.on('SIGINT', () => stop(130))
  process.on('SIGTERM', () => stop(143))
  child.on('error', async (error) => {
    console.error(say(`No pude arrancar el motor: ${error.message}`, `Could not start the engine: ${error.message}`, env))
    await stop(1)
  })
  child.on('exit', async (code) => {
    if (stopping) return
    if (code === 0 && target.kind === 'example') await loadExampleData(engine.path, target.folder, env)
    if (code === 0) {
      console.log(say(`El motor terminó su parte; el servidor sigue en ${origin}. Ctrl-C para parar.`, `The engine finished its part; the dev server keeps running at ${origin}. Press Ctrl-C to stop.`, env))
    } else {
      console.error(say(`El motor terminó con código ${code}.`, `The engine exited with code ${code}.`, env))
      await stop(code ?? 1)
    }
  })
  return null
}

/**
 * Joins the actions made from `index.js` once before starting. A failure does not stop `dev`: the engine keeps the
 * previous `main.js`, and the failure is printed.
 */
export async function syncAtStart(target, env = process.env, { sync = syncFunctions, print = console.log } = {}) {
  try {
    const report = await sync(target.folder, target.appDir)
    for (const line of reportLines(report, env)) print(line)
  } catch (error) {
    print(say(`No pude juntar las acciones: ${error.message}`, `Could not join the actions: ${error.message}`, env))
  }
}

/** Asks to load the example data and waits for the person to confirm (or to say it was already there). */
async function loadExampleData(enginePath, folder, env) {
  const appId = JSON.parse(readFileSync(join(folder, 'app', 'app.json'), 'utf8')).id
  console.log(say('Cargando los datos de ejemplo: confirma la carga en la pantalla del motor…', 'Loading the example data: confirm the load on the engine screen…', env))
  const code = await new Promise((done) => {
    const loader = spawn(enginePath, importArgs(appId, join(folder, 'seed')), { stdio: 'inherit', env })
    loader.on('error', () => done(1))
    loader.on('exit', (c) => done(c ?? 1))
  })
  if (code !== 0) {
    console.error(say('Los datos de ejemplo no se cargaron (si ya los tenías, es lo esperado: la carga es una sola vez).', 'The example data was not loaded (if you already had it, that is expected: the load happens once).', env))
  }
}

if (isMain(import.meta.url)) {
  const code = await main()
  if (code !== null) process.exit(code)
}
