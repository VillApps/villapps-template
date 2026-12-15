import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { resolveTarget } from './base/bin/app-dir.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
// The tests see the app in `app/`; in a bare copy of the template (no app of its own) they see the example of the base.
const target = resolveTarget({ root })
const example = target.kind === 'none' || process.env.VILLAPPS_EXAMPLE === '1' ? resolveTarget({ root, example: true }) : target

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // The longest first: the test of a custom view imports from `@villapps/base/testing`.
      '@villapps/base/testing': fileURLToPath(new URL('./base/public/testing.ts', import.meta.url)),
      '@villapps/base': fileURLToPath(new URL('./base/public/index.ts', import.meta.url)),
      '@villapps-app': example.appDir,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./base/testing/setup.ts'],
    include: ['base/**/*.test.{ts,tsx}', 'app/**/*.test.{ts,tsx}'],
    css: false,
    testTimeout: 10_000,
    // Which app the tests are looking at: `example` or `app` (the tests of the example and of what finds it are skipped otherwise).
    // The language of the console messages is pinned here, so the suite gives the same result on any machine: the tests
    // assume Spanish unless they pass their own `LANG`. `LC_ALL`, `LC_MESSAGES` and `LANGUAGE` go empty because they
    // outrank `LANG` in `spanish(env)` and the children the tests spawn inherit them.
    env: { VILLAPPS_TEST_APP: example.kind, LANG: 'es_MX.UTF-8', LC_ALL: '', LC_MESSAGES: '', LANGUAGE: '' },
  },
})
