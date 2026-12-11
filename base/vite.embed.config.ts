import { posix, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build as esbuild } from 'esbuild'
import { defineConfig, normalizePath, type Plugin } from 'vite'
import { alias, root, target, uiRoot } from './vite.shared'

// The embedded build: `embed.js` (a single module, with no other chunk or path) and `embed.css`, which the phone puts in
// a web view with no network. It runs after the window one, which empties `dist/`. As a library (`lib`), Vite includes
// images and fonts in the file itself and adds no preloads.
export default defineConfig({
  root: uiRoot,
  plugins: [react(), heavyBaseLibraries(), oneModule()],
  resolve: { alias },
  // A library does not replace it by itself, and a web view has no `process`.
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: fileURLToPath(new URL('../dist/embed', import.meta.url)),
    emptyOutDir: true,
    copyPublicDir: false,
    // Nothing is minified or down-leveled here: `oneModule` does it when it joins the chunks.
    target: 'esnext',
    minify: false,
    cssMinify: true,
    cssTarget: ['chrome107', 'safari16'],
    modulePreload: false,
    reportCompressedSize: false,
    lib: { entry: fileURLToPath(new URL('./ui/src/embed.tsx', import.meta.url)), formats: ['es'], fileName: () => 'embed.js', cssFileName: 'embed' },
  },
})

/**
 * The map canvas and the scan viewer bring large libraries that are not needed there: requesting them from the base
 * fails, and the base already draws its own without them. The ones the app imports stay.
 */
function heavyBaseLibraries(): Plugin {
  const base = normalizePath(`${root}base/`)
  const app = normalizePath(`${target.appDir}${sep}`)
  const stub = '\0villapps-embed-without'
  return {
    name: 'villapps-embed-heavy-libraries',
    enforce: 'pre',
    resolveId(source, importer) {
      const library = /^(maplibre-gl|three)(?:\/|$)/.exec(source)
      if (!library || !importer) return null
      const from = normalizePath(importer)
      if (!from.startsWith(base) || from.startsWith(app) || from.includes('/node_modules/')) return null
      return /\.css$/.test(source) ? `${stub}.css` : { id: `${stub}:${library[1]}`, syntheticNamedExports: true }
    },
    load(id) {
      if (id === `${stub}.css`) return ''
      if (id.startsWith(`${stub}:`)) return `throw new Error(${JSON.stringify(`${id.slice(stub.length + 1)} is not part of the embedded page.`)})\nexport default {}`
      return null
    },
  }
}

/**
 * Joins the chunks into a single module and minifies it. esbuild does it and not Rollup's `inlineDynamicImports`, because
 * Rollup runs everything on load: a view that fails on import (e.g. because it uses a storage that is not there) would
 * take the others down. With esbuild each `import()` stays lazy and fails alone, inside its error boundary.
 */
function oneModule(): Plugin {
  const at = '/villapps-embed/'
  return {
    name: 'villapps-embed-one-module',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      const chunks = new Map<string, string>()
      const css: string[] = []
      const extra: string[] = []
      let entry = ''
      for (const [file, output] of Object.entries(bundle)) {
        if (output.type === 'chunk') {
          chunks.set(file, output.code)
          if (output.isEntry) entry = file
        } else if (file.endsWith('.css')) css.push(String(output.source))
        else extra.push(file)
        delete bundle[file]
      }
      // What Vite cannot include (a `new Worker` in its own file): whatever uses it fails alone, the rest works.
      for (const file of extra) this.warn(`${file} no cabe en la página incrustada: lo que lo use no servirá en el celular. / ${file} cannot be part of the embedded page: whatever uses it will not work on a phone.`)
      const built = await esbuild({
        entryPoints: [`${at}${entry}`],
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'browser',
        target: 'es2020',
        // Safari 15 and the Android web view have it, and esbuild cannot down-level it.
        supported: { 'top-level-await': true },
        // A module loaded from a Blob has no folder: whatever builds an address from its own fails in its place.
        define: { 'import.meta.url': '"about:blank"' },
        minify: true,
        charset: 'utf8',
        legalComments: 'none',
        logLevel: 'silent',
        plugins: [
          {
            name: 'chunks',
            setup(b) {
              b.onResolve({ filter: /.*/ }, ({ path, importer, kind }) => {
                const full = path.startsWith('.') ? posix.join(posix.dirname(importer), path) : path
                if (full.startsWith(at) && chunks.has(full.slice(at.length))) return { path: full, namespace: 'chunk' }
                // What the app requests from outside when used (`import('https://…')`) fails there; requested on load, there is no module.
                return kind === 'dynamic-import' ? { path, external: true } : { errors: [{ text: `No cabe en un solo módulo / cannot be part of one module: ${path}` }] }
              })
              b.onLoad({ filter: /.*/, namespace: 'chunk' }, ({ path }) => ({ contents: chunks.get(path.slice(at.length))!, loader: 'js' }))
            },
          },
        ],
      })
      this.emitFile({ type: 'asset', fileName: 'embed.js', source: built.outputFiles[0]!.text })
      this.emitFile({ type: 'asset', fileName: 'embed.css', source: css.join('\n') })
    },
  }
}
