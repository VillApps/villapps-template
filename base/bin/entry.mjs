// Whether a script in base/bin was opened as a command (`node base/bin/<script>.mjs`) or imported by another module (the tests).
// Node loads the module by its real path: if the folder was opened through a link, `process.argv[1]` carries the path of
// the link and, compared unresolved, the script would think it was imported and would exit with 0 doing nothing. That is
// why the path is resolved before comparing it, in a single place for all the scripts.
import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** `moduleUrl` is the script's `import.meta.url`; `invokedPath`, the path it was opened with (`process.argv[1]`). */
export function isMain(moduleUrl, invokedPath = process.argv[1]) {
  if (!invokedPath) return false
  return moduleUrl === pathToFileURL(realpathSync(invokedPath)).href
}
