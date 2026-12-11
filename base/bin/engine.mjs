// Looks for the engine program (`villapps-engine`). It neither downloads nor installs it: it says so if it does not find it.
import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

const isWindows = (platform) => platform === 'win32'
const exeName = (platform) => (isWindows(platform) ? 'villapps-engine.exe' : 'villapps-engine')

/** The user's engine folder: VILLAPPS_ENGINE_HOME or the one of each system (as the engine resolves it). */
export function engineHome({ env = process.env, platform = process.platform, home = homedir() } = {}) {
  if (env.VILLAPPS_ENGINE_HOME) return env.VILLAPPS_ENGINE_HOME
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'VillApps Engine')
  if (isWindows(platform)) return join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'VillApps Engine')
  return join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'villapps-engine')
}

/**
 * Where the installer of each system leaves it (the engine's installer: ROOT_MAC, ROOT_LINUX, ROOT_WINDOWS and
 * current_engine). They are written as they are, with the separator of their system.
 */
export function installedEngine(platform = process.platform) {
  if (platform === 'darwin') return '/Library/VillApps Engine/current/bin/villapps-engine'
  if (isWindows(platform)) return 'C:\\Program Files\\VillApps Engine\\current\\bin\\villapps-engine.exe'
  return '/opt/villapps-engine/current/bin/villapps-engine'
}

/** The engine's only download page (the engine's `install::DOWNLOAD_URL`). */
export const DOWNLOAD_URL = 'https://villapps.com/descarga/motor/'

const isFile = (path) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * Order: `VILLAPPS_ENGINE` (the program or the folder that has it), `<engine folder>/bin`, the PATH and where the
 * installer leaves it.
 * Returns `{ path, source }`, or `{ path: null, tried }` with what was looked for.
 */
export function findEngine({ env = process.env, platform = process.platform, home = homedir(), fileExists = isFile } = {}) {
  const tried = []
  const name = exeName(platform)
  if (env.VILLAPPS_ENGINE) {
    const given = env.VILLAPPS_ENGINE
    const candidates = [given, join(given, name), join(given, 'bin', name)]
    for (const candidate of candidates) {
      tried.push(candidate)
      if (fileExists(candidate)) return { path: candidate, source: 'VILLAPPS_ENGINE' }
    }
    // An explicit variable that points to nothing is an error, not an invitation to look elsewhere.
    return { path: null, tried, explicit: true }
  }
  const own = join(engineHome({ env, platform, home }), 'bin', name)
  tried.push(own)
  if (fileExists(own)) return { path: own, source: 'engine folder' }
  for (const dir of (env.PATH || '').split(delimiter).filter(Boolean)) {
    const candidate = join(dir, name)
    if (fileExists(candidate)) return { path: candidate, source: 'PATH' }
  }
  tried.push(`PATH (${name})`)
  const installed = installedEngine(platform)
  tried.push(installed)
  if (fileExists(installed)) return { path: installed, source: 'installed' }
  return { path: null, tried }
}

/** Does the console say the person speaks Spanish? The start-up messages go in Spanish or in English. */
export function spanish(env = process.env) {
  return /^es/i.test(env.LC_ALL || env.LC_MESSAGES || env.LANG || '')
}

export function say(es, en, env = process.env) {
  return spanish(env) ? es : en
}

export function engineNotFound(result, env = process.env) {
  const where = result.tried.map((t) => `  - ${t}`).join('\n')
  return say(
    `No encontré el motor de VillApps (villapps-engine). Busqué en:\n${where}\nBájalo de ${DOWNLOAD_URL} e instálalo, o apunta VILLAPPS_ENGINE al programa.`,
    `Could not find the VillApps engine (villapps-engine). Looked in:\n${where}\nDownload it from ${DOWNLOAD_URL} and install it, or point VILLAPPS_ENGINE at the program.`,
    env,
  )
}

// --- One engine per machine -----------------------------------------------------------------------------------------
// If the machine has VillApps installed as a system service, `npm run dev` and `npm run check` never start another
// engine: they talk to the service's if they can open its channel and, if not, they say so. The paths and names are the
// ones written by `villapps-engine service install`.
export const LAUNCHD_PLIST = '/Library/LaunchDaemons/com.villapps.engine.plist'
export const SYSTEMD_UNIT_PATH = '/etc/systemd/system/villapps-engine.service'
export const WINDOWS_SERVICE = 'VillAppsEngine'
export const ENGINE_IS_SERVICE_RULE = 'engine_is_service'

/** The system folder of the service engine (the one `serve --system` uses). */
export function systemEngineHome({ env = process.env, platform = process.platform } = {}) {
  if (platform === 'darwin') return '/Library/Application Support/VillApps Engine'
  if (isWindows(platform)) return join(env.ProgramData || 'C:\\ProgramData', 'VillApps Engine')
  return '/var/lib/villapps-engine'
}

const scQuery = () => spawnSync('sc.exe', ['query', WINDOWS_SERVICE], { stdio: 'ignore', windowsHide: true }).status === 0

/** Is the service unit installed? Returns `'launchd'`, `'systemd'`, `'windows-service'` or `null`. */
export function installedUnit({ platform = process.platform, fileExists = existsSync, serviceExists = scQuery } = {}) {
  if (platform === 'darwin') return fileExists(LAUNCHD_PLIST) ? 'launchd' : null
  if (isWindows(platform)) return serviceExists(WINDOWS_SERVICE) ? 'windows-service' : null
  return fileExists(SYSTEMD_UNIT_PATH) ? 'systemd' : null
}

/** The socket of the service's control channel (Mac and Linux). */
export function serviceChannelPath({ env = process.env, platform = process.platform } = {}) {
  return join(systemEngineHome({ env, platform }), 'run', 'engine.sock')
}

// Mac and Linux: the socket opens if this account can read and write it (the system folder is 0700, owned by the
// service account: only it and root get in). Windows cannot be guessed from here (the pipe name carries the fingerprint
// of the canonical path that the engine computes): it is let through and `villapps-engine` opens the pipe or says `engine_is_service`.
const canOpen = (path) => {
  try {
    accessSync(path, constants.R_OK | constants.W_OK)
    return true
  } catch {
    return false
  }
}

const runQuiet = (program, args) => spawnSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true })

/**
 * Is the service running? What the system says, without being an administrator: `'running'`, `'stopped'` or `null` if it
 * could not be known (then nothing is claimed). Mac: `launchctl print system/com.villapps.engine` (not loaded, or `state`
 * other than `running`, counts as stopped); Linux: `systemctl is-active villapps-engine`. Windows is not asked here (see `engineRoute`).
 */
export function serviceState({ platform = process.platform, run = runQuiet } = {}) {
  if (platform === 'darwin') {
    const r = run('launchctl', ['print', 'system/com.villapps.engine'])
    if (r.error) return null
    if (r.status !== 0) return 'stopped'
    const state = /^\s*state = (.+)$/m.exec(r.stdout ?? '')?.[1]?.trim()
    return state === undefined ? null : state === 'running' ? 'running' : 'stopped'
  }
  if (isWindows(platform)) return null
  const r = run('systemctl', ['is-active', 'villapps-engine'])
  if (r.error) return null
  const state = String(r.stdout ?? '').trim()
  if (state === 'active' || state === 'reloading') return 'running'
  if (state === 'inactive' || state === 'failed') return 'stopped'
  return null
}

/**
 * The decision of one engine per machine: `own` (no service, or in test mode: its engine only opens test folders, never
 * the service's data), `service` (there is a service and its channel opens: the engine program talks to it) or `blocked`
 * (there is a service and its channel does not open from this account: nothing is started). When blocking, `stopped` says
 * whether the system counts the service as stopped (no channel because it is not running), to say it that way and not
 * "manage it from your other computer".
 */
export function engineRoute({ env = process.env, platform = process.platform, testMode = false, unit, channelOpen = canOpen, state = serviceState } = {}) {
  const found = unit === undefined ? installedUnit({ platform }) : unit
  if (!found || testMode) return { route: 'own' }
  const open = isWindows(platform) || channelOpen(serviceChannelPath({ env, platform }))
  if (open) return { route: 'service', unit: found }
  return { route: 'blocked', unit: found, stopped: state({ platform }) === 'stopped' }
}

/** How the service is checked and started again on each system (like the engine's `restart_hint`). */
function restartHint(platform) {
  if (platform === 'darwin') return 'sudo launchctl kickstart -k system/com.villapps.engine'
  return 'sudo systemctl restart villapps-engine'
}

/** The `engine_is_service` message; with `route.stopped`, the one for an installed service that is not running. */
export function engineIsService(env = process.env, route = {}, platform = process.platform) {
  if (route.stopped) {
    const hint = restartHint(platform)
    return say(
      `Esta máquina tiene VillApps instalado como servidor, pero el servicio no está corriendo. Mira por qué con «villapps-engine service status» y vuelve a arrancarlo con «${hint}».`,
      `This machine has VillApps installed as a server, but the service is not running. See why with "villapps-engine service status" and start it again with "${hint}".`,
      env,
    )
  }
  return say(
    'Esta máquina tiene VillApps como servidor; adminístralo desde tu otra computadora.',
    'This machine runs VillApps as a server; manage it from your other computer.',
    env,
  )
}

export { existsSync }
