// Keeps the `main.js` of the actions made from `index.js` up to date while `npm run dev` runs: when a file of an action
// (or the library lock) is saved, it joins them again. Never two joins at once; a burst of saves is one join.
import { relative, resolve, sep } from 'node:path'
import { say } from './engine.mjs'
import { reportLines, syncFunctions } from './functions-build.mjs'

/** Whether a change at `path` can alter a generated `main.js` (the output itself and `node_modules` cannot). */
export function isRelevant(path, { root, appDir }) {
  const file = resolve(path)
  if (file === resolve(root, 'package-lock.json') || file === resolve(appDir, 'package.json')) return true
  const rel = relative(resolve(appDir), file)
  if (rel === '' || rel.startsWith('..') || resolve(rel) === rel) return false
  const parts = rel.split(sep)
  if (parts.includes('node_modules')) return false
  // The generated output: app/functions/<name>/main.js and its temporary file (writing it must not start another join).
  if (parts.length === 3 && parts[0] === 'functions' && (parts[2] === 'main.js' || /^main\.js\..*\.tmp$/.test(parts[2]))) return false
  return true
}

/** A Vite plugin: remakes the generated actions when the app's files or the lock change. */
export function functionsWatcher({ root, appDir, sync = syncFunctions, log, delayMs = 150 }) {
  return {
    name: 'villapps-functions',
    configureServer(server) {
      const print = log ?? ((line) => server.config.logger.info(`[villapps] ${line}`))
      server.watcher.add(resolve(root, 'package-lock.json'))
      let timer = null
      let running = false
      let again = false

      const run = async () => {
        running = true
        try {
          const report = await sync(root, appDir)
          for (const line of reportLines(report)) print(line)
        } catch (error) {
          print(say(`No pude juntar las acciones: ${error?.message ?? error}`, `Could not join the actions: ${error?.message ?? error}`))
        } finally {
          running = false
        }
        if (again) {
          again = false
          schedule()
        }
      }
      const schedule = () => {
        if (running) {
          again = true
          return
        }
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          timer = null
          void run()
        }, delayMs)
      }
      server.watcher.on('all', (event, path) => {
        if (!['add', 'change', 'unlink'].includes(event)) return
        if (isRelevant(path, { root, appDir })) schedule()
      })
    },
  }
}
