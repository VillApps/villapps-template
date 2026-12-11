// @vitest-environment node
// The dev server joins again the actions made from `index.js` when their files are saved.
import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import config from '../vite.config'
import { functionsWatcher, isRelevant } from './functions-watch.mjs'

// The bodies of functions-build.mjs come from another front: here only the seam is used, with a stand-in.
vi.mock('./functions-build.mjs', () => ({
  syncFunctions: vi.fn(),
  reportLines: (report: { rebuilt: string[]; failed: { name: string }[] }) => [
    ...report.rebuilt.map((n) => `ok ${n}`),
    ...report.failed.map((p) => `fail ${p.name}`),
  ],
}))

const root = '/proj'
const appDir = join(root, 'app')
const report = { rebuilt: ['x'], upToDate: [], failed: [], gaps: [] }

function setup(sync: (r: string, a: string) => Promise<unknown>) {
  const watcher = Object.assign(new EventEmitter(), { add: vi.fn() })
  const lines: string[] = []
  const plugin = functionsWatcher({ root, appDir, sync: sync as never, log: (l) => lines.push(l), delayMs: 100 })
  ;(plugin.configureServer as (s: unknown) => void)({ watcher, config: { logger: { info: () => {} } } })
  return { watcher, lines }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('isRelevant', () => {
  it.each([
    ['app/functions/x/index.js', true],
    ['app/functions/x/lib/util.js', true],
    ['app/functions/x/main.js', false],
    ['app/functions/x/main.js.4242.tmp', false],
    ['app/functions/x/node_modules/a/index.js', false],
    ['app/package.json', true],
    ['package-lock.json', true],
    ['elsewhere/file.js', false],
  ])('%s -> %s', (p, expected) => {
    expect(isRelevant(join(root, p), { root, appDir })).toBe(expected)
  })
})

describe('functionsWatcher', () => {
  it('watches the lock of the libraries', () => {
    const { watcher } = setup(async () => report)
    expect(watcher.add).toHaveBeenCalledWith(join(root, 'package-lock.json'))
  })

  it('a save of index.js or a neighbour file is one join after the delay, and its lines are logged', async () => {
    const sync = vi.fn(async () => report)
    const { watcher, lines } = setup(sync)
    watcher.emit('all', 'change', join(appDir, 'functions/x/index.js'))
    watcher.emit('all', 'add', join(appDir, 'functions/x/util.js'))
    expect(sync).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith(root, appDir)
    expect(lines).toEqual(['ok x'])
  })

  it('the generated main.js, node_modules and directory events start nothing; the lock does', async () => {
    const sync = vi.fn(async () => report)
    const { watcher } = setup(sync)
    watcher.emit('all', 'change', join(appDir, 'functions/x/main.js'))
    watcher.emit('all', 'change', join(appDir, 'node_modules/a/index.js'))
    watcher.emit('all', 'addDir', join(appDir, 'functions/y'))
    await vi.advanceTimersByTimeAsync(500)
    expect(sync).not.toHaveBeenCalled()
    watcher.emit('all', 'change', join(root, 'package-lock.json'))
    await vi.advanceTimersByTimeAsync(100)
    expect(sync).toHaveBeenCalledTimes(1)
  })

  it('a burst of 5 changes is one join', async () => {
    const sync = vi.fn(async () => report)
    const { watcher } = setup(sync)
    for (let i = 0; i < 5; i++) {
      watcher.emit('all', 'change', join(appDir, 'functions/x/index.js'))
      await vi.advanceTimersByTimeAsync(30)
    }
    await vi.advanceTimersByTimeAsync(200)
    expect(sync).toHaveBeenCalledTimes(1)
  })

  it('events during a running join make exactly one more, never two at once', async () => {
    let active = 0
    let peak = 0
    let release: () => void = () => {}
    const sync = vi.fn(async () => {
      active++
      peak = Math.max(peak, active)
      await new Promise<void>((done) => (release = done))
      active--
      return report
    })
    const { watcher } = setup(sync)
    watcher.emit('all', 'change', join(appDir, 'functions/x/index.js'))
    await vi.advanceTimersByTimeAsync(100)
    expect(sync).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 3; i++) watcher.emit('all', 'change', join(appDir, 'functions/x/index.js'))
    await vi.advanceTimersByTimeAsync(500)
    expect(sync).toHaveBeenCalledTimes(1)
    release()
    await vi.advanceTimersByTimeAsync(100)
    expect(sync).toHaveBeenCalledTimes(2)
    release()
    await vi.advanceTimersByTimeAsync(500)
    expect(sync).toHaveBeenCalledTimes(2)
    expect(peak).toBe(1)
  })

  it('a join that throws is logged and the next event still joins', async () => {
    const sync = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(report)
    const { watcher, lines } = setup(sync)
    watcher.emit('all', 'change', join(appDir, 'functions/x/index.js'))
    await vi.advanceTimersByTimeAsync(100)
    expect(lines.join('\n')).toContain('boom')
    watcher.emit('all', 'change', join(appDir, 'functions/x/index.js'))
    await vi.advanceTimersByTimeAsync(100)
    expect(sync).toHaveBeenCalledTimes(2)
    expect(lines).toContain('ok x')
  })

  it('vite.config carries the plugin', () => {
    const plugins = (config.plugins ?? []).flat() as Plugin[]
    expect(plugins.some((p) => p?.name === 'villapps-functions')).toBe(true)
  })
})

// dev.mjs has no declaration file: only this helper is typed here.
type SyncAtStart = (target: { folder: string; appDir: string }, env: object, hooks: { sync: () => Promise<never>; print: (line: string) => void }) => Promise<void>
const loadSyncAtStart = async () => ((await import('./dev.mjs' as string)) as { syncAtStart: SyncAtStart }).syncAtStart

describe('syncAtStart', () => {
  const target = { folder: root, appDir }
  it('prints the report lines', async () => {
    const print = vi.fn()
    const syncAtStart = await loadSyncAtStart()
    await syncAtStart(target, {}, { sync: async () => ({ ...report, failed: [{ name: 'z' }] }) as never, print })
    expect(print.mock.calls.map((c) => c[0])).toEqual(['ok x', 'fail z'])
  })
  it('does not throw when the join throws: it prints the error', async () => {
    const print = vi.fn()
    const syncAtStart = await loadSyncAtStart()
    await expect(syncAtStart(target, {}, { sync: async () => Promise.reject(new Error('boom')), print })).resolves.toBeUndefined()
    expect(print.mock.calls[0]?.[0]).toContain('boom')
  })
})
