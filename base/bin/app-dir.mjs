// Which app runs in this folder. A real app brings its own in `app/` (with `app/app.json`); a bare copy of the
// template brings none and offers the example of the base (`base/example/`, which is a template folder in miniature:
// its `app/` is the example app). Everything that needs to know (start-up, check, Vite, tests) asks here.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const EXAMPLE_FOLDER = join('base', 'example')

/** Does the folder bring its own app (`app/app.json`)? */
export function hasOwnApp(root) {
  return existsSync(join(root, 'app', 'app.json'))
}

/**
 * What gets started: `{ kind: 'app' | 'example' | 'none', folder, appDir }`. `folder` is the one given to the engine (the
 * one that has `app/`); `appDir` is the `app/` folder the interface reads. The example is chosen with `example: true`.
 */
export function resolveTarget({ root, example = false }) {
  if (example) {
    const folder = resolve(root, EXAMPLE_FOLDER)
    return { kind: 'example', folder, appDir: join(folder, 'app') }
  }
  if (hasOwnApp(root)) return { kind: 'app', folder: root, appDir: join(root, 'app') }
  return { kind: 'none', folder: root, appDir: join(root, 'app') }
}

/** The text for a bare copy: there is no app to start, and how to start the example or add your own. */
export function bareCopyMessage(say, env = process.env) {
  return say(
    'Esta es una copia pelada de la plantilla: no trae una app propia (falta app/app.json).\n' +
      '  - Para ver el ejemplo con datos de ejemplo:  npm run example\n' +
      '  - Para empezar la tuya: crea app/app.json, app/screens/<nombre>/screen.json y app/menus/main.json.',
    'This is a bare copy of the template: it has no app of its own (app/app.json is missing).\n' +
      '  - To see the example with example data:  npm run example\n' +
      '  - To start yours: create app/app.json, app/screens/<name>/screen.json and app/menus/main.json.',
    env,
  )
}
