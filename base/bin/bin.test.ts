// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
// @ts-expect-error start-up .mjs modules, without types
import { DOWNLOAD_URL, engineHome, engineIsService, engineNotFound, engineRoute, findEngine, installedEngine, installedUnit, say, serviceChannelPath, serviceState, systemEngineHome } from './engine.mjs'
// @ts-expect-error start-up .mjs modules, without types
import { engineArgs, importArgs, parseArgs } from './dev.mjs'
// @ts-expect-error start-up .mjs modules, without types
import { main as checkMain } from './check.mjs'
import { GENERATED_MARK, main as buildMain } from './functions-build.mjs'
// @ts-expect-error start-up .mjs modules, without types
import { controlChannel, describeError, isSameFolder, main as publishMain, parseArgs as publishArgs, windowsEngineHome } from './publish.mjs'
import { bareCopyMessage, resolveTarget } from './app-dir.mjs'
import { isMain } from './entry.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-bin-'))
/** In an app made from the template (with its `app/app.json`) there is no bare copy to test in this folder. */
const ownApp = existsSync(join(root, 'app', 'app.json'))
// One engine per machine: the checks in this process do not look at whether THIS machine has the service installed (a test
// that passes or fails depending on the machine proves nothing); the ones that run in another process use `--test-mode`, which skips that guard.
const SIN_SERVICIO = { unit: null }
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

/** A fake "engine": records the arguments it was called with, says something and exits with the code it is asked for. */
function fakeEngine(name: string, exitCode = 0, says = 'fake engine says hi'): { path: string; log: string } {
  const log = join(tmp, `${name}.log`)
  const path = join(tmp, name)
  writeFileSync(path, `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n')\nconsole.log(${JSON.stringify(says)})\nprocess.exit(${exitCode})\n`)
  chmodSync(path, 0o755)
  return { path, log }
}

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => ok(port))
    })
    server.on('error', fail)
  })

describe('start-up · finding the engine', () => {
  it('VILLAPPS_ENGINE rules: the program, or the folder that has it; if it does not exist it is an error, not a search', () => {
    const exists = (set: string[]) => (p: string) => set.includes(p)
    expect(findEngine({ env: { VILLAPPS_ENGINE: '/x/villapps-engine' }, platform: 'darwin', fileExists: exists(['/x/villapps-engine']) })).toEqual({ path: '/x/villapps-engine', source: 'VILLAPPS_ENGINE' })
    expect(findEngine({ env: { VILLAPPS_ENGINE: '/x' }, platform: 'linux', fileExists: exists(['/x/bin/villapps-engine']) }).path).toBe('/x/bin/villapps-engine')
    const missing = findEngine({ env: { VILLAPPS_ENGINE: '/nada', PATH: '/bin' }, platform: 'linux', fileExists: () => false })
    expect(missing.path).toBeNull()
    expect(missing.explicit).toBe(true)
  })

  it('then it looks in the user\'s engine folder and in the PATH', () => {
    const home = '/home/ana'
    expect(engineHome({ env: {}, platform: 'darwin', home })).toBe('/home/ana/Library/Application Support/VillApps Engine')
    expect(engineHome({ env: {}, platform: 'linux', home })).toBe('/home/ana/.local/share/villapps-engine')
    expect(engineHome({ env: { XDG_DATA_HOME: '/data' }, platform: 'linux', home })).toBe('/data/villapps-engine')
    expect(engineHome({ env: { LOCALAPPDATA: 'C:\\L' }, platform: 'win32', home })).toContain('VillApps Engine')
    expect(engineHome({ env: { VILLAPPS_ENGINE_HOME: '/h' }, platform: 'darwin', home })).toBe('/h')
    const own = findEngine({ env: { VILLAPPS_ENGINE_HOME: '/h' }, platform: 'linux', home, fileExists: (p: string) => p === '/h/bin/villapps-engine' })
    expect(own).toEqual({ path: '/h/bin/villapps-engine', source: 'engine folder' })
    const onPath = findEngine({ env: { PATH: '/a:/b' }, platform: 'linux', home, fileExists: (p: string) => p === '/b/villapps-engine' })
    expect(onPath).toEqual({ path: '/b/villapps-engine', source: 'PATH' })
    expect(findEngine({ env: { PATH: '/a' }, platform: 'win32', home: 'C:\\u', fileExists: () => false }).tried.at(-1)).toContain('villapps-engine.exe')
  })

  it('finally it looks where the installer of each system leaves it', () => {
    const at = (platform: string) => installedEngine(platform)
    expect(at('darwin')).toBe('/Library/VillApps Engine/current/bin/villapps-engine')
    expect(at('linux')).toBe('/opt/villapps-engine/current/bin/villapps-engine')
    expect(at('win32')).toBe('C:\\Program Files\\VillApps Engine\\current\\bin\\villapps-engine.exe')
    for (const platform of ['darwin', 'linux', 'win32']) {
      const found = findEngine({ env: { PATH: '/a' }, platform, home: '/home/ana', fileExists: (p: string) => p === at(platform) })
      expect(found).toEqual({ path: at(platform), source: 'installed' })
    }
    // The PATH goes first: a development engine in the PATH beats the installed one.
    const both = findEngine({ env: { PATH: '/dev' }, platform: 'linux', home: '/home/ana', fileExists: (p: string) => p === '/dev/villapps-engine' || p === at('linux') })
    expect(both.source).toBe('PATH')
  })

  it('without an engine, it says where to download it: the only download page', () => {
    expect(DOWNLOAD_URL).toBe('https://villapps.com/descarga/motor/')
    const missing = findEngine({ env: { PATH: '/a' }, platform: 'darwin', home: '/home/ana', fileExists: () => false })
    expect(missing.tried.at(-1)).toBe(installedEngine('darwin'))
    for (const LANG of ['es_ES.UTF-8', 'en_GB.UTF-8']) {
      const text = engineNotFound(missing, { LANG })
      expect(text).toContain(DOWNLOAD_URL)
      expect(text).toContain(installedEngine('darwin'))
    }
  })

  it('messages come out in Spanish or English depending on the system', () => {
    expect(say('hola', 'hi', { LANG: 'es_MX.UTF-8' })).toBe('hola')
    expect(say('hola', 'hi', { LANG: 'en_US.UTF-8' })).toBe('hi')
    expect(say('hola', 'hi', {})).toBe('hi')
  })
})

describe('start-up · one engine per machine', () => {
  const files = (set: string[]) => (p: string) => set.includes(p)

  it('looks for the installed unit of each system, only its own', () => {
    const all = files(['/Library/LaunchDaemons/com.villapps.engine.plist', '/etc/systemd/system/villapps-engine.service'])
    expect(installedUnit({ platform: 'darwin', fileExists: all })).toBe('launchd')
    expect(installedUnit({ platform: 'linux', fileExists: all })).toBe('systemd')
    expect(installedUnit({ platform: 'win32', fileExists: all, serviceExists: (name: string) => name === 'VillAppsEngine' })).toBe('windows-service')
    expect(installedUnit({ platform: 'win32', fileExists: all, serviceExists: () => false })).toBeNull()
    expect(installedUnit({ platform: 'linux', fileExists: files(['/Library/LaunchDaemons/com.villapps.engine.plist']) })).toBeNull()
    expect(installedUnit({ platform: 'darwin', fileExists: files([]) })).toBeNull()
  })

  it('the service folder and socket are those of `serve --system`', () => {
    expect(systemEngineHome({ platform: 'darwin' })).toBe('/Library/Application Support/VillApps Engine')
    expect(systemEngineHome({ platform: 'linux' })).toBe('/var/lib/villapps-engine')
    expect(systemEngineHome({ platform: 'win32', env: { ProgramData: 'D:\\PD' } })).toContain('VillApps Engine')
    expect(serviceChannelPath({ platform: 'linux' })).toBe('/var/lib/villapps-engine/run/engine.sock')
  })

  it('the decision table: without a unit, as before; with a unit, it talks to the service if its channel opens and says so if not', () => {
    expect(engineRoute({ unit: null, channelOpen: () => false })).toEqual({ route: 'own' })
    expect(engineRoute({ unit: 'systemd', platform: 'linux', channelOpen: () => true })).toEqual({ route: 'service', unit: 'systemd' })
    expect(engineRoute({ unit: 'systemd', platform: 'linux', channelOpen: () => false, state: () => 'running' })).toEqual({ route: 'blocked', unit: 'systemd', stopped: false })
    // installed but stopped: no channel because it is not running, and it says so
    expect(engineRoute({ unit: 'systemd', platform: 'linux', channelOpen: () => false, state: () => 'stopped' })).toEqual({ route: 'blocked', unit: 'systemd', stopped: true })
    expect(engineRoute({ unit: 'launchd', platform: 'darwin', channelOpen: () => false, state: () => null }).stopped).toBe(false)
    const asked: string[] = []
    engineRoute({ unit: 'launchd', platform: 'darwin', channelOpen: (p: string) => (asked.push(p), true) })
    expect(asked).toEqual(['/Library/Application Support/VillApps Engine/run/engine.sock'])
    // Test mode uses its own test folder: it does not touch the service.
    expect(engineRoute({ unit: 'systemd', platform: 'linux', testMode: true, channelOpen: () => false })).toEqual({ route: 'own' })
    // Windows: the engine computes the pipe name; it is not blocked from here.
    expect(engineRoute({ unit: 'windows-service', platform: 'win32', channelOpen: () => false }).route).toBe('service')
  })

  it('the message says it is a server and that it is managed from another computer', () => {
    expect(engineIsService({ LANG: 'es_MX.UTF-8' })).toBe('Esta máquina tiene VillApps como servidor; adminístralo desde tu otra computadora.')
    expect(engineIsService({ LANG: 'en_US.UTF-8' })).toContain('manage it from your other computer')
  })

  it('with the service installed but stopped it says it is not running and how to check it, not "manage it from your other computer"', () => {
    const mac = engineIsService({ LANG: 'es_MX.UTF-8' }, { stopped: true }, 'darwin')
    expect(mac).toBe('Esta máquina tiene VillApps instalado como servidor, pero el servicio no está corriendo. Mira por qué con «villapps-engine service status» y vuelve a arrancarlo con «sudo launchctl kickstart -k system/com.villapps.engine».')
    const linux = engineIsService({ LANG: 'en_US.UTF-8' }, { stopped: true }, 'linux')
    expect(linux).toContain('the service is not running')
    expect(linux).toContain('villapps-engine service status')
    expect(linux).toContain('sudo systemctl restart villapps-engine')
    expect(linux).not.toContain('other computer')
  })

  it('the service state comes from launchctl or systemctl; what is not understood is null', () => {
    const asked: string[][] = []
    const run = (out: { status?: number; stdout?: string; error?: Error }) => (p: string, a: string[]) => (asked.push([p, ...a]), { status: 0, stdout: '', ...out })
    expect(serviceState({ platform: 'darwin', run: run({ stdout: 'system/com.villapps.engine = {\n\tstate = running\n\t\tstate = active\n' }) })).toBe('running')
    expect(asked[0]).toEqual(['launchctl', 'print', 'system/com.villapps.engine'])
    expect(serviceState({ platform: 'darwin', run: run({ stdout: '\tstate = not running\n' }) })).toBe('stopped')
    expect(serviceState({ platform: 'darwin', run: run({ status: 113 }) })).toBe('stopped') // not loaded
    expect(serviceState({ platform: 'darwin', run: run({ stdout: 'otra cosa' }) })).toBeNull()
    expect(serviceState({ platform: 'darwin', run: run({ error: new Error('ENOENT') }) })).toBeNull()
    expect(serviceState({ platform: 'linux', run: run({ stdout: 'active\n' }) })).toBe('running')
    expect(serviceState({ platform: 'linux', run: run({ status: 3, stdout: 'inactive\n' }) })).toBe('stopped')
    expect(serviceState({ platform: 'linux', run: run({ status: 3, stdout: 'failed\n' }) })).toBe('stopped')
    expect(serviceState({ platform: 'linux', run: run({ stdout: 'activating\n' }) })).toBeNull()
    expect(serviceState({ platform: 'win32', run: run({}) })).toBeNull()
  })
})

describe('start-up · dev', () => {
  it('reads the port and builds the engine call with the approved origin', () => {
    expect(parseArgs([], {})).toEqual({ port: 5173, testMode: false, example: false })
    expect(parseArgs(['--port', '5200', '--test-mode'], {})).toEqual({ port: 5200, testMode: true, example: false })
    expect(parseArgs(['--example'], {}).example).toBe(true)
    expect(parseArgs([], { VILLAPPS_DEV_PORT: '5300' }).port).toBe(5300)
    expect(() => parseArgs(['--nope'], {})).toThrow()
    expect(() => parseArgs(['--port', '0'], {})).toThrow()
    expect(engineArgs('/app', 'http://127.0.0.1:5173', false)).toEqual(['dev', '/app', '--dev-origin', 'http://127.0.0.1:5173'])
    expect(engineArgs('/app', 'http://127.0.0.1:5173', true).at(-1)).toBe('--test-mode')
    expect(importArgs('example', '/seed')).toEqual(['import', '--app', 'example', '--from', '/seed', '--wait'])
  })

  it('starts Vite on 127.0.0.1, calls `villapps-engine dev` with the folder and the origin, and stops with Ctrl-C', async () => {
    const engine = fakeEngine('engine-ok')
    const port = await freePort()
    const child = spawn(process.execPath, [join(here, 'dev.mjs'), '--example', '--port', String(port), '--test-mode'], {
      env: { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    const exited = new Promise<number | null>((ok) => child.on('exit', (code) => ok(code)))
    const deadline = Date.now() + 30_000
    while (!output.includes('keeps running') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50))
    expect(output).toContain(`Dev server at http://127.0.0.1:${port}`)
    expect(output).toContain('fake engine says hi')
    // The example is started with its own folder, and when the engine finishes its part its example data is requested.
    const calls = readFileSync(engine.log, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    expect(calls[0]).toEqual(['dev', join(root, 'base', 'example'), '--dev-origin', `http://127.0.0.1:${port}`, '--test-mode'])
    expect(calls[1]).toEqual(['import', '--app', 'example', '--from', join(root, 'base', 'example', 'seed'), '--wait'])
    const page = await fetch(`http://127.0.0.1:${port}/`)
    expect(await page.text()).toContain('<div id="root">')
    child.kill('SIGINT')
    expect(await exited).toBe(130)
  }, 60_000)

  it('if the engine exits with an error, start-up stops Vite and exits with that code', async () => {
    const engine = fakeEngine('engine-bad', 3)
    const port = await freePort()
    const result = spawnSync(process.execPath, [join(here, 'dev.mjs'), '--example', '--port', String(port), '--test-mode'], {
      env: { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' },
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(result.status).toBe(3)
    expect(result.stderr).toContain('The engine exited with code 3.')
  }, 60_000)

  it('without an engine it says so and starts nothing', () => {
    const result = spawnSync(process.execPath, [join(here, 'dev.mjs'), '--example', '--test-mode'], {
      // VILLAPPS_ENGINE pointing to nothing: on a machine with the engine installed it would otherwise be found and started.
      env: { PATH: '/usr/bin:/bin', HOME: join(tmp, 'sin-motor'), LANG: 'en_US.UTF-8', VILLAPPS_ENGINE: join(tmp, 'sin-motor', 'none') },
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Could not find the VillApps engine')
  })

  it.skipIf(ownApp)('in a bare copy of the template it says there is no app, offers the example and starts nothing', () => {
    const engine = fakeEngine('engine-bare')
    const result = spawnSync(process.execPath, [join(here, 'dev.mjs')], {
      env: { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' },
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('bare copy of the template')
    expect(result.stderr).toContain('npm run example')
    expect(result.stdout).not.toContain('Dev server')
    expect(() => readFileSync(engine.log, 'utf8')).toThrow()
  })
})

describe('start-up · which app runs', () => {
  it('an app with its app/app.json runs its own; without it the copy is bare; the example is requested separately', () => {
    const own = mkdtempSync(join(tmp, 'own-'))
    mkdirSync(join(own, 'app'))
    expect(resolveTarget({ root: own })).toMatchObject({ kind: 'none', folder: own })
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    expect(resolveTarget({ root: own })).toEqual({ kind: 'app', folder: own, appDir: join(own, 'app') })
    // The example is not put in the app's folder: it has its own inside base/.
    expect(resolveTarget({ root: own, example: true })).toEqual({ kind: 'example', folder: join(own, 'base', 'example'), appDir: join(own, 'base', 'example', 'app') })
  })

  it('the example is a complete template folder and the bare template brings nothing in app/ that the base changes', () => {
    const example = resolveTarget({ root, example: true })
    for (const file of ['app.json', 'menus/main.json', 'screens/notes/screen.json', 'screens/overview/screen.json', 'screens/overview/View.tsx', 'queries/notes_by_status.json', 'queries/notes_by_status.sql']) {
      expect(() => readFileSync(join(example.appDir, file))).not.toThrow()
    }
    // Nothing of the example lives in the paths of a real app (in an app made from the template, app/ is its own).
    if (!ownApp) expect(readdirSync(join(root, 'app'))).toEqual(['package.json'])
    else expect(() => readFileSync(join(root, 'app', 'screens', 'notes', 'screen.json'))).toThrow()
    expect(bareCopyMessage(say, { LANG: 'es_MX.UTF-8' })).toContain('npm run example')
  })

  it('the example data matches its manifest (how many records and its sha256)', () => {
    const seed = join(resolveTarget({ root, example: true }).folder, 'seed')
    const manifest = JSON.parse(readFileSync(join(seed, 'manifest.json'), 'utf8')) as { pantallas: Record<string, { registros: number; sha256: string }> }
    for (const [screen, expected] of Object.entries(manifest.pantallas)) {
      const bytes = readFileSync(join(seed, `${screen}.jsonl`))
      const records = bytes.toString().trim().split('\n').map((line) => JSON.parse(line) as { id: number })
      expect({ registros: records.length, sha256: createHash('sha256').update(bytes).digest('hex') }, `${screen}: regenera manifest.json si cambiaste el .jsonl`).toEqual(expected)
      expect(new Set(records.map((r) => r.id)).size).toBe(records.length)
    }
  })
})

describe('start-up · check', () => {
  it('calls `villapps-engine check` with the folder, checks the types, and fails if the engine fails', () => {
    const ok = fakeEngine('check-ok')
    const good = spawnSync(process.execPath, [join(here, 'check.mjs'), '--example', '--test-mode'], { env: { ...process.env, VILLAPPS_ENGINE: ok.path, LANG: 'en_US.UTF-8' }, encoding: 'utf8', timeout: 120_000 })
    expect(good.stdout).toContain('fake engine says hi')
    expect(good.stdout).toContain('All good.')
    expect(good.status).toBe(0)
    expect(JSON.parse(readFileSync(ok.log, 'utf8').trim())).toEqual(['check', join(root, 'base', 'example'), '--json'])

    const bad = fakeEngine('check-bad', 2)
    const failed = spawnSync(process.execPath, [join(here, 'check.mjs'), '--example', '--test-mode'], { env: { ...process.env, VILLAPPS_ENGINE: bad.path, LANG: 'en_US.UTF-8' }, encoding: 'utf8', timeout: 120_000 })
    expect(failed.status).toBe(1)
    expect(failed.stdout).toContain('TypeScript types (tsc)')
    expect(failed.stdout).toContain('The check found problems.')
  }, 240_000)

  it('opened through a link to the folder, the check runs and fails if the engine fails (it does not exit silently with 0)', () => {
    const link = join(tmp, 'carpeta-enlazada')
    symlinkSync(root, link, 'junction')
    const bad = fakeEngine('check-enlace', 2)
    const out = spawnSync(process.execPath, [join(link, 'base', 'bin', 'check.mjs'), '--example', '--test-mode'], { env: { ...process.env, VILLAPPS_ENGINE: bad.path, LANG: 'en_US.UTF-8' }, encoding: 'utf8', timeout: 120_000 })
    expect(existsSync(bad.log)).toBe(true)
    expect(out.stdout).toContain('The check found problems.')
    expect(out.status).toBe(1)
  }, 240_000)

  it('the touched files of base/ come out apart, as notices: they are not atom errors and do not make the command fail', () => {
    // A fake engine that speaks `--json` like the real one: an atom error, an atom warning and three base ones.
    const report = {
      app: 'my_app',
      folder: 'x',
      source: 'local',
      errors: 1,
      diagnostics: [
        { severity: 'error', file: 'app/screens/notes/screen.json', field: '/fields/2', rule: 'required', message: 'A choice field needs options.', atom: 'screen:app.notes', using_last_valid: true },
        { severity: 'warning', file: 'app/queries/total.json', rule: 'class_not_supported', message: 'Not served yet.', atom: 'query:app.total', using_last_valid: false },
        { severity: 'warning', file: 'base/ui/src/App.tsx', rule: 'base_file_modified', message: 'Modified file of the base.', atom: '' },
        { severity: 'warning', file: 'base/sdk/client.ts', rule: 'base_file_missing', message: 'Missing file of the base.', atom: '' },
        { severity: 'warning', file: 'base/extra.ts', rule: 'base_file_unlisted', message: 'Unlisted file in the base.', atom: '' },
      ],
      skipped: [],
    }
    const withErrors = fakeEngine('check-base', 2, JSON.stringify(report))
    const out = spawnSync(process.execPath, [join(here, 'check.mjs'), '--example', '--test-mode'], { env: { ...process.env, VILLAPPS_ENGINE: withErrors.path, LANG: 'en_US.UTF-8' }, encoding: 'utf8', timeout: 120_000 })
    const [atoms = '', base = ''] = out.stdout.split(/^Base \(/m)
    expect(out.status).toBe(1) // because of the atom error, not because of the base
    // The atoms' problems: the error and its warning, counted without the base ones.
    expect(atoms).toContain('app/screens/notes/screen.json')
    expect(atoms).toContain('my_app: 1 errors, 1 warnings.')
    expect(atoms).not.toContain('base/ui/src/App.tsx')
    // The base ones, apart, with their file and saying they are not failures.
    expect(base).toContain('3 notices; they are not failures')
    for (const file of ['base/ui/src/App.tsx', 'base/sdk/client.ts', 'base/extra.ts']) expect(base).toContain(file)
    expect(base).not.toContain('app/screens/notes/screen.json')

    // Only base notices: the command does not fail and the atoms app comes out "no problems".
    const onlyBase = fakeEngine('check-only-base', 0, JSON.stringify({ ...report, errors: 0, diagnostics: report.diagnostics.filter((d) => d.file.startsWith('base/')) }))
    const quiet = spawnSync(process.execPath, [join(here, 'check.mjs'), '--example', '--test-mode'], { env: { ...process.env, VILLAPPS_ENGINE: onlyBase.path, LANG: 'es_MX.UTF-8' }, encoding: 'utf8', timeout: 120_000 })
    expect(quiet.status).toBe(0)
    expect(quiet.stdout).toContain('my_app: sin problemas.')
    expect(quiet.stdout).toContain('Base (3 avisos; no son fallos, la app sigue):')
    expect(quiet.stdout).toContain('Todo en orden.')
  }, 240_000)

  it('in an app with its app/ it checks that app, not the example', async () => {
    const own = mkdtempSync(join(tmp, 'check-own-'))
    mkdirSync(join(own, 'app'))
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    const engine = fakeEngine('check-own')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const code = await checkMain([], { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' }, { root: own, route: SIN_SERVICIO })
    log.mockRestore()
    expect(code).toBe(0)
    expect(JSON.parse(readFileSync(engine.log, 'utf8').trim())).toEqual(['check', own, '--json'])
  }, 120_000)

  it('with the service installed and stopped it does not call the engine and says the service is not running', async () => {
    const own = mkdtempSync(join(tmp, 'check-stopped-'))
    mkdirSync(join(own, 'app'))
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    const engine = fakeEngine('check-stopped')
    const errors: string[] = []
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const err = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args.join(' ')))
    const route = { unit: 'launchd', channelOpen: () => false, state: () => 'stopped' }
    const code = await checkMain([], { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' }, { root: own, route })
    log.mockRestore()
    err.mockRestore()
    expect(code).toBe(1)
    expect(errors.join('\n')).toMatch(/the service is not running.*\[engine_is_service\]/)
    expect(() => readFileSync(engine.log, 'utf8')).toThrow() // the engine was not called
  }, 120_000)

  // Windows: the template cannot see from here whether the service's pipe opens and lets it through; the engine
  // says `engine_is_service` and checks the folder in its own process. That "checked" is not the service app's: it is
  // blocked as on Mac and Linux.
  it('if the engine says the machine is a server (Windows), the atoms do not count as checked', async () => {
    const own = mkdtempSync(join(tmp, 'check-win-service-'))
    mkdirSync(join(own, 'app'))
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    const said = { app: 'example', folder: own, source: 'local', errors: 0, diagnostics: [], skipped: [{ check: 'query_prepare', reason: 'engine_is_service', what: 'x' }] }
    const engine = fakeEngine('check-win-service', 0, JSON.stringify(said))
    const out: string[] = []
    const errors: string[] = []
    const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void out.push(args.join(' ')))
    const err = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args.join(' ')))
    const route = { unit: 'windows-service', platform: 'win32' }
    const code = await checkMain([], { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' }, { root: own, route })
    log.mockRestore()
    err.mockRestore()
    expect(code).toBe(1)
    expect(errors.join('\n')).toContain('Atoms and base not checked.')
    expect(out.join('\n')).not.toContain('example: no problems.')
    expect(out.join('\n')).toContain('The check found problems.')
  }, 120_000)

  it('a badly made text file of the app fails the check and is named (broken JSON, null, a value that is not text)', async () => {
    const own = mkdtempSync(join(tmp, 'check-messages-'))
    mkdirSync(join(own, 'app', 'messages'), { recursive: true })
    mkdirSync(join(own, 'app', 'field-types', 'stars'), { recursive: true })
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    writeFileSync(join(own, 'app', 'messages', 'en.json'), '{ "a": "bien" }')
    const run = async () => {
      const lines: string[] = []
      const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void lines.push(args.join(' ')))
      const code = await checkMain([], { ...process.env, VILLAPPS_ENGINE: fakeEngine('check-messages').path, LANG: 'en_US.UTF-8' }, { root: own, route: SIN_SERVICIO })
      log.mockRestore()
      return { code, out: lines.join('\n') }
    }
    expect((await run()).out).not.toContain('Text files with problems')

    writeFileSync(join(own, 'app', 'messages', 'es.json'), '{ "a": ')
    writeFileSync(join(own, 'app', 'messages', 'fr.json'), 'null')
    writeFileSync(join(own, 'app', 'messages', 'pt.json'), '{ "a": { "b": 1 } }')
    writeFileSync(join(own, 'app', 'field-types', 'stars', 'messages.json'), '{ "en": { "x": 3 } }')
    const bad = await run()
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('Text files with problems')
    expect(bad.out).toMatch(/app\/messages\/es\.json\s+is not valid JSON/)
    expect(bad.out).toMatch(/app\/messages\/fr\.json\s+must be a map of texts/)
    expect(bad.out).toMatch(/app\/messages\/pt\.json\s+every value must be a text \(a\)/)
    expect(bad.out).toMatch(/app\/field-types\/stars\/messages\.json\s+every value must be a text \(en\.x\)/)
    expect(bad.out).not.toMatch(/app\/messages\/en\.json\s+is not/)
  }, 120_000)

  it('a loose measure in the CSS or in a view fails the check with file, line and the name to use; with its own-measure reason it passes; a long text is only a notice', async () => {
    const own = mkdtempSync(join(tmp, 'check-measures-'))
    mkdirSync(join(own, 'app', 'screens', 'board'), { recursive: true })
    mkdirSync(join(own, 'app', 'messages'), { recursive: true })
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    const view = (pad: string) => `export function View() {\n  return <div style={{ ${pad} }}>x</div>\n}\n`
    const run = async () => {
      const lines: string[] = []
      const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void lines.push(args.join(' ')))
      const code = await checkMain([], { ...process.env, VILLAPPS_ENGINE: fakeEngine('check-measures').path, LANG: 'en_US.UTF-8' }, { root: own, route: SIN_SERVICIO })
      log.mockRestore()
      return { code, out: lines.join('\n') }
    }

    writeFileSync(join(own, 'app', 'screens', 'board', 'board.css'), '.board {\n  padding: 12px;\n}\n')
    writeFileSync(join(own, 'app', 'screens', 'board', 'View.tsx'), view('marginTop: 8'))
    writeFileSync(join(own, 'app', 'screens', 'board', 'View.test.tsx'), view('marginTop: 8'))
    const loose = await run()
    expect(loose.code).toBe(1)
    expect(loose.out).toContain('Loose measures (2)')
    expect(loose.out).toMatch(/app\/screens\/board\/board\.css:2.*padding.*12px.*var\(--space-4\)/)
    expect(loose.out).toMatch(/app\/screens\/board\/View\.tsx:2.*marginTop.*8.*var\(--space-3\)/)
    expect(loose.out).not.toContain('View.test.tsx')

    writeFileSync(join(own, 'app', 'screens', 'board', 'board.css'), '.board {\n  padding: 12px; /* own-measure: the board lines up with the printed form */\n}\n')
    writeFileSync(join(own, 'app', 'screens', 'board', 'View.tsx'), view('marginTop: 8 // own-measure: aligns with the chart axis\n'))
    writeFileSync(join(own, 'app', 'messages', 'en.json'), JSON.stringify({ 'board.button.save': 'Save the board and close it now', 'board.help': 'Short help.' }))
    const excepted = await run()
    expect(excepted.out).not.toContain('Loose measures')
    expect(excepted.out).toContain('Long texts (1 notices')
    expect(excepted.out).toContain('board.button.save')
    expect(excepted.code).toBe(0)
  }, 120_000)

  it('in a bare copy it says so, offers the example, checks only the types and does not say "all good"', async () => {
    // A separate bare copy (only app/package.json), so the test is also valid in an app made from the template.
    const bare = mkdtempSync(join(tmp, 'check-bare-'))
    mkdirSync(join(bare, 'app'))
    writeFileSync(join(bare, 'app', 'package.json'), '{}')
    const engine = fakeEngine('check-bare')
    const lines: string[] = []
    const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void lines.push(args.join(' ')))
    const code = await checkMain([], { ...process.env, VILLAPPS_ENGINE: engine.path, LANG: 'en_US.UTF-8' }, { root: bare, route: SIN_SERVICIO })
    log.mockRestore()
    const stdout = lines.join('\n')
    expect(stdout).toContain('bare copy of the template')
    expect(stdout).toContain('npm run example')
    expect(stdout).toContain('atoms were not checked')
    expect(stdout).not.toContain('All good.')
    expect(code).toBe(0)
    expect(() => readFileSync(engine.log, 'utf8')).toThrow()
  }, 120_000)
})

describe('publishing · npm run publish', () => {
  it('reads its options and finds the control channel of the engine folder', () => {
    expect(publishArgs([])).toEqual({ build: true })
    expect(publishArgs(['--no-build'])).toEqual({ build: false })
    expect(() => publishArgs(['--nope'])).toThrow()
    expect(controlChannel({ env: {}, platform: 'darwin', home: '/h' })).toBe('/h/run/engine.sock')
    expect(controlChannel({ env: {}, platform: 'win32', home: 'C:\\h' })).toMatch(/^\\\\\.\\pipe\\villapps-engine-[0-9a-f]{16}$/)
  })

  it('on Windows it names the pipe with the engine\'s canonical path (verbatim prefix), not with the one it was given', () => {
    // Vectors: the first 16 hex digits of the SHA-256 of the canonical path in UTF-8, which is what `EngineHome::pipe_name` does
    // (in the engine: `Sha256::digest(canonicalize(root).to_string_lossy().as_bytes())`). On Windows,
    // `canonicalize` gives `\\?\C:\…` and `\\?\UNC\server\share\…`; libuv (`realpathSync.native`) gives the same without the prefix and it is
    // simulated with `realpath`. They are generated with `printf %s '<path>' | shasum -a 256 | cut -c1-16`; the formula was checked against
    // the real `pipe_name` by compiling the engine on Mac (`/tmp/fx3h` → `5ee9d541ca0a15ee` = SHA-256 of `/private/tmp/fx3h`).
    const pipe = (home: string, native: (p: string) => string) => controlChannel({ env: {}, platform: 'win32', home, realpath: native })
    // folder with a drive letter; the real capitalization of each segment comes from the system call, not from what was typed
    expect(pipe('c:\\users\\ana\\villapps engine', () => 'C:\\Users\\Ana\\VillApps Engine')).toBe('\\\\.\\pipe\\villapps-engine-0fd7d376cc71e406')
    // network folder: `\\servidor\compartida\Motor` → `\\?\UNC\servidor\compartida\Motor`
    expect(pipe('Z:\\Motor', () => '\\\\servidor\\compartida\\Motor')).toBe('\\\\.\\pipe\\villapps-engine-7a38c7ec519fe368')
    // with non-ASCII characters
    expect(pipe('D:\\Datos\\Motor-ñandú', (p) => p)).toBe('\\\\.\\pipe\\villapps-engine-0921291fada5b061')
    // already with the prefix, as is; without a folder (it does not exist yet) it keeps the given path, like the engine
    expect(windowsEngineHome('x', { realpath: () => '\\\\?\\C:\\h' })).toBe('\\\\?\\C:\\h')
    expect(windowsEngineHome('C:\\h', { realpath: () => { throw new Error('ENOENT') } })).toBe('C:\\h')
    // the name does not change on Mac and Linux
    expect(controlChannel({ env: {}, platform: 'linux', home: '/h', realpath: () => '/otra' })).toBe('/h/run/engine.sock')
  })

  it('recognizes the app folder even if the engine gives it with the literal Windows prefix', () => {
    const real = (p: string) => p
    const win = { platform: 'win32' as const, realpath: real }
    expect(isSameFolder('\\\\?\\C:\\Users\\Ana\\mi app', 'C:\\Users\\ana\\mi app', win)).toBe(true)
    expect(isSameFolder('\\\\?\\UNC\\srv\\apps\\x', '\\\\srv\\apps\\x\\', win)).toBe(true)
    expect(isSameFolder('\\\\?\\C:\\Users\\Ana\\otra', 'C:\\Users\\Ana\\mi app', win)).toBe(false)
    expect(isSameFolder('/Users/ana/App', '/Users/ana/app', { platform: 'darwin', realpath: real })).toBe(false)
    expect(isSameFolder('/a', '/a', { platform: 'darwin', realpath: real })).toBe(true)
    expect(isSameFolder('x', 'x', { platform: 'win32', realpath: () => { throw new Error('ENOENT') } })).toBe(false)
  })

  it('says the rule and the file when the engine rejects the page', () => {
    const body = { error: { code: 'validation_failed', message: 'La página no es válida.', details: [{ rule: 'page_invalid', file: 'dist/big.bin', message: 'pasa de 10 MiB' }] } }
    expect(describeError({ status: 422, body }, { LANG: 'en_US' })).toBe('La página no es válida.\n  - page_invalid (dist/big.bin): pasa de 10 MiB')
  })

  /** An app folder with its `dist/` and a fake engine on a socket: records the calls and answers what it is told to. */
  async function withEngine(answers: { apps: unknown; page: { status: number; body: unknown } }, run: (ctx: { appRoot: string; socketPath: string; calls: string[] }) => Promise<void>) {
    const dir = mkdtempSync(join(tmp, 'pub-'))
    const appRoot = join(dir, 'app-root')
    mkdirSync(join(appRoot, 'app'), { recursive: true })
    mkdirSync(join(appRoot, 'dist'))
    writeFileSync(join(appRoot, 'app', 'app.json'), JSON.stringify({ id: 'mi_app' }))
    writeFileSync(join(appRoot, 'dist', 'index.html'), '<div id="root"></div>')
    const socketPath = join(dir, 'e.sock')
    const calls: string[] = []
    const server = createHttpServer((req, res) => {
      calls.push(`${req.method} ${req.url} ${req.headers['villapps-client']}`)
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (req.method === 'GET' && req.url === '/v1/apps') return send(200, { apps: typeof answers.apps === 'function' ? (answers.apps as (r: string) => unknown)(appRoot) : answers.apps })
      return send(answers.page.status, answers.page.body)
    })
    await new Promise<void>((ok) => server.listen(socketPath, ok))
    try {
      await run({ appRoot, socketPath, calls })
    } finally {
      await new Promise((ok) => server.close(ok))
    }
  }
  const apps = (status: string) => (appRoot: string) => [{ id: 'mi_app', folder: appRoot, status }]
  const quietLogs = () => {
    const out: string[] = []
    vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')))
    vi.spyOn(console, 'error').mockImplementation((...a) => void out.push(a.join(' ')))
    return out
  }

  it('asks the engine to take dist/ of the approved app, sending it no paths, and says the fingerprint and the size', async () => {
    const page = { status: 201, body: { app: 'mi_app', published: true, current: { fingerprint: 'abcdef0123456789', published_at: 'x', files: 12, bytes: 20480 }, previous: null, stale: false } }
    await withEngine({ apps: apps('approved'), page }, async ({ appRoot, socketPath, calls }) => {
      const out = quietLogs()
      expect(await publishMain(['--no-build'], { LANG: 'en_US' }, { root: appRoot, socketPath })).toBe(0)
      expect(calls).toEqual(['GET /v1/apps npm-run-publish', 'POST /v1/apps/mi_app/page npm-run-publish'])
      expect(out.join('\n')).toContain('Page published (fingerprint abcdef012345): 12 files, 20 KiB.')
      vi.restoreAllMocks()
    })
  })

  it('builds the page and then the embedded one; if the embedded one fails or does not fit, it says so and publishes without it', async () => {
    const page = { status: 201, body: { app: 'mi_app', published: true, current: { fingerprint: 'abcdef0123456789', published_at: 'x', files: 12, bytes: 20480 }, previous: null, stale: false } }
    await withEngine({ apps: apps('approved'), page }, async ({ appRoot, socketPath, calls }) => {
      const embed = join(appRoot, 'dist', 'embed')
      const steps: string[] = []
      const buildFn = async () => void steps.push('page')
      const embedFn = async (at: string) => {
        steps.push('embed')
        mkdirSync(join(at, 'dist', 'embed'), { recursive: true })
        writeFileSync(join(at, 'dist', 'embed', 'embed.js'), '12345')
        writeFileSync(join(at, 'dist', 'embed', 'embed.css'), '1')
      }
      const out = quietLogs()
      const publish = (options: object, argv: string[] = []) => publishMain(argv, { LANG: 'en_US' }, { root: appRoot, socketPath, buildFn, ...options })
      expect(await publish({ embedFn })).toBe(0)
      expect(steps).toEqual(['page', 'embed'])
      expect(existsSync(join(embed, 'embed.js'))).toBe(true)
      expect(out.join('\n')).not.toContain('phones')
      // Without building, whatever is there is published.
      expect(await publish({ embedFn }, ['--no-build'])).toBe(0)
      expect(steps).toEqual(['page', 'embed'])

      const broken = async (at: string) => {
        await embedFn(at)
        throw new Error('broken on purpose')
      }
      expect(await publish({ embedFn: broken })).toBe(0)
      expect(existsSync(embed)).toBe(false)
      expect(out.join('\n')).toContain('will not open on phones until this is fixed and published again (the embedded build failed: broken on purpose)')
      expect(await publishMain([], { LANG: 'es_MX' }, { root: appRoot, socketPath, buildFn, embedFn: broken })).toBe(0)
      expect(out.join('\n')).toContain('no se abrirán en los celulares')
      expect(await publish({ embedFn, embedMaxBytes: 4 })).toBe(0)
      expect(existsSync(embed)).toBe(false)
      expect(out.join('\n')).toContain('5 bytes > 4')
      expect(await publish({ embedFn, embedTotalMaxBytes: 4 })).toBe(0)
      expect(existsSync(embed)).toBe(false)
      expect(out.join('\n')).toMatch(/dist\/: \d+ bytes > 4/)
      expect(calls.filter((c) => c.startsWith('POST'))).toHaveLength(6)
      vi.restoreAllMocks()
    })
  })

  it('does not publish an app the person did not approve nor one the engine has in another folder', async () => {
    await withEngine({ apps: apps('pending_approval'), page: { status: 201, body: {} } }, async ({ appRoot, socketPath, calls }) => {
      const out = quietLogs()
      expect(await publishMain(['--no-build'], { LANG: 'en_US' }, { root: appRoot, socketPath })).toBe(1)
      expect(out.join('\n')).toContain('has not approved')
      expect(calls).toEqual(['GET /v1/apps npm-run-publish'])
      vi.restoreAllMocks()
    })
    await withEngine({ apps: [{ id: 'mi_app', folder: '/otra', status: 'approved' }], page: { status: 201, body: {} } }, async ({ appRoot, socketPath }) => {
      const out = quietLogs()
      expect(await publishMain(['--no-build'], { LANG: 'en_US' }, { root: appRoot, socketPath })).toBe(1)
      expect(out.join('\n')).toContain('in another folder')
      vi.restoreAllMocks()
    })
  })

  it('shows the engine\'s rejection with its rule; and without an engine or without dist/ it says so and exits with an error', async () => {
    const rejected = { status: 422, body: { error: { code: 'validation_failed', message: 'La página no es válida.', details: [{ rule: 'page_invalid', file: 'dist/x' }] } } }
    await withEngine({ apps: apps('approved'), page: rejected }, async ({ appRoot, socketPath }) => {
      const out = quietLogs()
      expect(await publishMain(['--no-build'], { LANG: 'en_US' }, { root: appRoot, socketPath })).toBe(1)
      expect(out.join('\n')).toContain('page_invalid (dist/x)')
      vi.restoreAllMocks()
    })
    await withEngine({ apps: apps('approved'), page: rejected }, async ({ appRoot }) => {
      const out = quietLogs()
      expect(await publishMain(['--no-build'], { LANG: 'en_US' }, { root: appRoot, socketPath: join(appRoot, 'nadie.sock') })).toBe(1)
      expect(out.join('\n')).toContain('Could not talk to the engine')
      rmSync(join(appRoot, 'dist'), { recursive: true })
      expect(await publishMain(['--no-build'], { LANG: 'en_US' }, { root: appRoot, socketPath: join(appRoot, 'nadie.sock') })).toBe(1)
      expect(out.join('\n')).toContain('There is no dist/index.html')
      vi.restoreAllMocks()
    })
  })
})

describe('start-up · opened through a link to the folder', () => {
  // Node loads each script by its real path and `process.argv[1]` carries the link's: if the script does not resolve it, it
  // thinks it was imported and exits with 0 doing nothing (the manifest and the guide would go stale without warning).
  const link = join(tmp, 'carpeta-enlazada-scripts')
  symlinkSync(root, link, 'junction')
  const run = (script: string, args: string[]) =>
    spawnSync(process.execPath, [join(link, 'base', 'bin', script), ...args], { env: { ...process.env, LANG: 'en_US.UTF-8' }, encoding: 'utf8', timeout: 120_000 })

  it('isMain resolves the link before comparing and is false if there is no path', () => {
    const real = join(root, 'base', 'bin', 'entry.mjs')
    const url = pathToFileURL(real).href
    expect(isMain(url, join(link, 'base', 'bin', 'entry.mjs'))).toBe(true)
    expect(isMain(url, real)).toBe(true)
    expect(isMain(url, join(root, 'base', 'bin', 'check.mjs'))).toBe(false)
    expect(isMain(url, undefined)).toBe(false)
  })

  it('manifest --check checks the manifest instead of exiting silently', () => {
    const out = run('manifest.mjs', ['--check'])
    expect(out.stdout + out.stderr).toContain('base/manifest.json')
  }, 120_000)

  it('guide --check checks the guide reference instead of exiting silently', () => {
    const out = run('guide.mjs', ['--check'])
    expect(out.stdout).toContain('The guide reference')
  }, 120_000)

  it.each(['dev.mjs', 'publish.mjs'])('%s reads its options and rejects one that does not exist instead of exiting with 0', (script) => {
    const out = run(script, ['--opcion-que-no-existe'])
    expect(out.stderr).toContain('unknown option: --opcion-que-no-existe')
    expect(out.status).toBe(2)
  }, 120_000)
})

describe('start-up · check · actions with libraries (index.js)', () => {
  const EN = { ...process.env, LANG: 'en_US.UTF-8' }
  const emptyReport = { rebuilt: [], upToDate: [], failed: [], gaps: [] }

  function appWith(name: string): string {
    const own = mkdtempSync(join(tmp, `${name}-`))
    mkdirSync(join(own, 'app'))
    writeFileSync(join(own, 'app', 'app.json'), '{}')
    return own
  }
  function addAction(own: string, files: Record<string, string>) {
    mkdirSync(join(own, 'app', 'functions', 'x'), { recursive: true })
    for (const [file, text] of Object.entries(files)) writeFileSync(join(own, 'app', 'functions', 'x', file), text)
  }
  async function runCheck(own: string, engine: { path: string }, options: Record<string, unknown> = {}, argv: string[] = []) {
    const lines: string[] = []
    const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void lines.push(args.join(' ')))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const code = await checkMain(argv, { ...EN, VILLAPPS_ENGINE: engine.path }, { root: own, route: SIN_SERVICIO, ...options })
      return { code, out: lines.join('\n') }
    } finally {
      log.mockRestore()
      err.mockRestore()
    }
  }

  it('joins before calling the engine, with the folder and appDir, and prints the lines', async () => {
    const own = appWith('sync-order')
    addAction(own, { 'index.js': 'export default 1' })
    const engine = fakeEngine('sync-order')
    const calls: unknown[][] = []
    const sync = async (...args: unknown[]) => {
      calls.push(args)
      expect(existsSync(engine.log)).toBe(false) // the engine has not been called yet
      return { ...emptyReport, rebuilt: ['x'] }
    }
    const { code, out } = await runCheck(own, engine, { sync })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.slice(0, 2)).toEqual([own, join(own, 'app')])
    expect(calls[0]![2]).toEqual({ write: true })
    expect(out).toContain('Actions with libraries (index.js)…')
    expect(existsSync(engine.log)).toBe(true)
    expect(code).toBe(0)
  }, 120_000)

  it('fails when an action could not be joined, even if the engine passes', async () => {
    const own = appWith('sync-failed')
    addAction(own, { 'index.js': 'export default 1' })
    const engine = fakeEngine('sync-failed')
    const sync = async () => ({ ...emptyReport, failed: [{ kind: 'no_default', name: 'x' }] })
    const { code, out } = await runCheck(own, engine, { sync })
    expect(code).toBe(1)
    expect(out).toContain('The check found problems.')
  }, 120_000)

  it('gaps alone are warnings: they do not fail', async () => {
    const own = appWith('sync-gaps')
    addAction(own, { 'index.js': 'export default 1' })
    const engine = fakeEngine('sync-gaps')
    const sync = async () => ({ ...emptyReport, upToDate: ['x'], gaps: [{ name: 'x', globals: ['Intl'] }] })
    const { code } = await runCheck(own, engine, { sync })
    expect(code).toBe(0)
  }, 120_000)

  it('with --types-only it does not join', async () => {
    const own = appWith('sync-types')
    const sync = vi.fn(async () => emptyReport)
    await runCheck(own, fakeEngine('sync-types'), { sync }, ['--types-only'])
    expect(sync).not.toHaveBeenCalled()
  }, 120_000)

  it('it joins also when the engine is not found, and the check fails', async () => {
    const own = appWith('sync-noengine')
    const sync = vi.fn(async () => emptyReport)
    const { code } = await runCheck(own, { path: join(tmp, 'no-such-engine') }, { sync })
    expect(sync).toHaveBeenCalledTimes(1)
    expect(code).toBe(1)
  }, 120_000)

  // needs A1 (the real `syncFunctions`)
  it('with the real join: a missing main.js is written, with the mark, and it says which', async () => {
    const own = appWith('real-missing')
    addAction(own, { 'index.js': "import { n } from './util.js'\nexport default () => n", 'util.js': 'export const n = 7' })
    const { code, out } = await runCheck(own, fakeEngine('real-missing'))
    const main = readFileSync(join(own, 'app', 'functions', 'x', 'main.js'), 'utf8')
    expect(main.startsWith(GENERATED_MARK)).toBe(true)
    expect(out).toContain('x')
    expect(code).toBe(0)
  }, 120_000)

  // needs A1
  it('with the real join: a stale generated main.js is rewritten', async () => {
    const own = appWith('real-stale')
    addAction(own, { 'index.js': 'export default () => 1', 'main.js': `${GENERATED_MARK}\nold` })
    await runCheck(own, fakeEngine('real-stale'))
    const main = readFileSync(join(own, 'app', 'functions', 'x', 'main.js'), 'utf8')
    expect(main.startsWith(GENERATED_MARK)).toBe(true)
    expect(main).not.toContain('\nold')
  }, 120_000)

  // needs A1
  it('with the real join: an index.js importing "fs" fails the check and leaves main.js as it was', async () => {
    const own = appWith('real-fs')
    const before = `${GENERATED_MARK}\nprevious`
    addAction(own, { 'index.js': "import fs from 'fs'\nexport default () => fs", 'main.js': before })
    const { code } = await runCheck(own, fakeEngine('real-fs'))
    expect(code).toBe(1)
    expect(readFileSync(join(own, 'app', 'functions', 'x', 'main.js'), 'utf8')).toBe(before)
  }, 120_000)

  // needs A1
  it('functions-build main(env, root) rebuilds the stale ones and returns 0, and 1 on failure', async () => {
    const good = appWith('build-good')
    addAction(good, { 'index.js': 'export default () => 1' })
    const bad = appWith('build-bad')
    addAction(bad, { 'index.js': "import fs from 'fs'\nexport default () => fs" })
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await buildMain(EN, good)).toBe(0)
      expect(readFileSync(join(good, 'app', 'functions', 'x', 'main.js'), 'utf8').startsWith(GENERATED_MARK)).toBe(true)
      expect(await buildMain(EN, bad)).toBe(1)
    } finally {
      log.mockRestore()
      err.mockRestore()
    }
  }, 120_000)

  it('the build script joins the actions before building the page', () => {
    const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
    expect(scripts.build.startsWith('node base/bin/functions-build.mjs && vite build')).toBe(true)
  })
})
