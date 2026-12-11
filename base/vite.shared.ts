import { fileURLToPath } from 'node:url'
import { resolveTarget } from './bin/app-dir.mjs'

// What the two builds of the page share: the window one (`vite.config.ts`) and the embedded one, which the phone opens
// (`vite.embed.config.ts`).

/** The root of the repository. */
export const root = fileURLToPath(new URL('..', import.meta.url))
/** The Vite root: the interface of the base. */
export const uiRoot = fileURLToPath(new URL('./ui', import.meta.url))
// The app being served: the one in `app/`, or the example of the base if the launch asked for it (`npm run example`).
export const target = resolveTarget({ root, example: process.env.VILLAPPS_EXAMPLE === '1' })

export const alias = {
  '@villapps/base': fileURLToPath(new URL('./public/index.ts', import.meta.url)),
  '@villapps-app': target.appDir,
}
