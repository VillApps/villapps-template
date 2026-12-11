import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { functionsWatcher } from './bin/functions-watch.mjs'
import { alias, root, target, uiRoot } from './vite.shared'

// Vite serves the interface of the base (`base/ui`) and allows reading the files of the app (its own views and field
// types), which the base finds through `@villapps-app` without importing them by name.
export default defineConfig({
  root: uiRoot,
  plugins: [react(), watchAppFolder(target.appDir), functionsWatcher({ root: target.folder, appDir: target.appDir })],
  resolve: { alias },
  server: { host: '127.0.0.1', fs: { allow: [root] } },
  build: {
    outDir: fileURLToPath(new URL('../dist', import.meta.url)),
    emptyOutDir: true,
    // The fonts go as files of the app, never inside the stylesheet: the window only lets the page load from its own
    // origin, and a `data:` font would be refused there.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
})

/**
 * The app folder lives outside the Vite root (`base/ui`), so Vite would not see a new file in it: a view or a field
 * type in a new folder would not show up until `npm run dev` was restarted. It is watched whole (without
 * `node_modules`, which Vite already ignores) so that the lookups by location (`import.meta.glob`) find out right away.
 */
function watchAppFolder(appDir: string): Plugin {
  return {
    name: 'villapps-watch-app-folder',
    configureServer(server) {
      server.watcher.add(appDir)
    },
  }
}
