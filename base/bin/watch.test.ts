// @vitest-environment node
// The app folder lives outside the Vite root: the dev server watches it so that a view or a field type
// in a new folder shows up in the open app without restarting `npm run dev`.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { describe, expect, it } from 'vitest'
import { resolveTarget } from './app-dir.mjs'
import config from '../vite.config'

describe('vite.config: the app folder', () => {
  it('the dev server watches the whole app folder', () => {
    const plugins = (config.plugins ?? []).flat() as Plugin[]
    const watch = plugins.find((p) => p?.name === 'villapps-watch-app-folder')
    expect(watch).toBeDefined()
    const added: string[] = []
    const hook = watch!.configureServer as (server: { watcher: { add(path: string): void } }) => void
    hook({ watcher: { add: (path) => added.push(path) } })
    const root = fileURLToPath(new URL('../..', import.meta.url))
    expect(added).toEqual([resolveTarget({ root }).appDir])
  })
})

// A hot update that reaches a file with components runs it again (Fast Refresh). The entry cannot be
// one (it would create a second React root over the page), and the component files that are rebuilt when
// a new view appears only export components (otherwise, the change bubbles up to the entry).
describe('hot updates', () => {
  const src = (f: string) => readFileSync(fileURLToPath(new URL(`../ui/src/${f}`, import.meta.url)), 'utf8')
  it('the entry (main.tsx) declares no components', () => {
    expect(src('main.tsx')).not.toMatch(/(function|const|class)\s+[A-Z]\w*\s*[(=<]/)
  })
  it.each(['views/ViewHost.tsx', 'shell/Shell.tsx'])('%s only exports components', (f) => {
    const exported = [...src(f).matchAll(/^export\s+(?:default\s+)?(?:function|const|class)\s+(\w+)/gm)].map((m) => m[1] ?? '')
    expect(exported.length).toBeGreaterThan(0)
    expect(exported.filter((name) => !/^[A-Z]/.test(name))).toEqual([])
  })
})
