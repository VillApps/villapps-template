import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { watchChanges, type ChangeHandlers } from './changes'
import { EngineClient } from './client'
import { EngineError } from './errors'
import { QueryStore } from './queries'
import { reloadIfStale } from '../ui/src/views/stale'

// The page recovers by itself: no extra open streams, no repeating what was refused and no reload loops.

const open = (fake: FakeEngine) => (fake as unknown as { controllers: Set<unknown> }).controllers.size

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const watch = (fake: FakeEngine, handlers: Partial<ChangeHandlers>) => watchChanges(fake.client(), fake.appId, { onChange() {}, onResync() {}, ...handlers })

describe('change stream', () => {
  it('the listener fails again and again: at most one stream stays open and everything is re-read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = new FakeEngine()
    let resyncs = 0
    const stop = watch(fake, {
      onChange() {
        throw new Error('boom')
      },
      onResync: () => void (resyncs += 1),
    })
    await vi.advanceTimersByTimeAsync(100)
    for (let n = 0; n < 8; n += 1) {
      fake.notify({ tables: ['notes'] })
      await vi.advanceTimersByTimeAsync(2_000)
    }
    expect(open(fake)).toBe(1)
    expect(resyncs).toBe(9)
    stop()
  })

  it('if it cannot re-read either, the attempt is closed before another one opens', async () => {
    const fake = new FakeEngine()
    const stop = watch(fake, {
      onResync() {
        throw new Error('boom')
      },
    })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fake.streams.length).toBeGreaterThan(6)
    expect(open(fake)).toBeLessThanOrEqual(1)
    stop()
  })

  it('a listener that fails on every notice does not re-read everything on every notice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = new FakeEngine()
    let resyncs = 0
    const stop = watch(fake, {
      onChange() {
        throw new Error('boom')
      },
      onResync: () => void (resyncs += 1),
    })
    await vi.advanceTimersByTimeAsync(100)
    for (let n = 0; n < 500; n += 1) {
      fake.notify({ tables: ['notes'] })
      await vi.advanceTimersByTimeAsync(20)
    }
    expect(resyncs).toBeGreaterThan(1)
    expect(resyncs).toBeLessThan(10)
    stop()
  })

  it('a recovery re-read that throws is tried again until it goes through', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = new FakeEngine()
    let resyncs = 0
    const stop = watch(fake, {
      onChange() {
        throw new Error('boom')
      },
      // The one of the opening goes through; the next two do not.
      onResync() {
        resyncs += 1
        if (resyncs === 2 || resyncs === 3) throw new Error('boom')
      },
    })
    await vi.advanceTimersByTimeAsync(100)
    fake.notify({ tables: ['notes'] })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(resyncs).toBe(4)
    stop()
  })

  it('back online it reopens a silent stream and leaves a recently heard one alone', async () => {
    const fake = new FakeEngine()
    const stop = watch(fake, {})
    await vi.advanceTimersByTimeAsync(100)
    fake.heartbeat()
    await vi.advanceTimersByTimeAsync(5_000)
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(100)
    expect(fake.streams.length).toBe(1)
    await vi.advanceTimersByTimeAsync(20_000)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(100)
    expect(fake.streams.length).toBe(2)
    expect(open(fake)).toBe(1)
    stop()
  })
})

describe('queries', () => {
  const store = (error: EngineError) => {
    const read = vi.fn().mockRejectedValueOnce(error).mockResolvedValue({ results: [{ id: 'app.q', columns: [], rows: [] }] })
    const queries = new QueryStore({ client: { readSnapshot: read } as never, app: 'a', tablesOf: () => null })
    queries.subscribe('app.q', undefined, () => {})
    return { read, queries }
  }

  it('a transient failure is retried by itself', async () => {
    const { read, queries } = store(new EngineError(502, 'unexpected_response', 'busy'))
    await vi.advanceTimersByTimeAsync(2_000)
    expect(read).toHaveBeenCalledTimes(2)
    expect(queries.getState('app.q').error).toBeNull()
  })

  it('a host that cannot be reached (500 with its rule) is retried; a 500 of the engine itself is not', async () => {
    const away = store(new EngineError(500, 'internal_error', 'away', [{ rule: 'host_unreachable', message: 'away' }]))
    const broken = store(new EngineError(500, 'internal_error', 'broken'))
    await vi.advanceTimersByTimeAsync(120_000)
    expect(away.read).toHaveBeenCalledTimes(2)
    expect(away.queries.getState('app.q').error).toBeNull()
    expect(broken.read).toHaveBeenCalledTimes(1)
  })

  it('an answer cut halfway is retried', async () => {
    let calls = 0
    const cut = () => new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"etag":"x","resu'))
      },
      pull(controller) {
        // The first time the connection breaks; the second, the body just ends early.
        if (calls === 1) controller.error(new TypeError('network error'))
        else controller.close()
      },
    })
    const answer = async () => {
      calls += 1
      return new Response(calls < 3 ? cut() : JSON.stringify({ etag: 'x', results: [{ id: 'app.q', columns: [], rows: [] }] }), { headers: { 'Content-Type': 'application/json' } })
    }
    const queries = new QueryStore({ client: new EngineClient({ door: 'http://127.0.0.1:1', token: 't', fetch: answer as typeof fetch }), app: 'a', tablesOf: () => null })
    queries.subscribe('app.q', undefined, () => {})
    await vi.advanceTimersByTimeAsync(10_000)
    expect(calls).toBe(3)
    expect(queries.getState('app.q')).toMatchObject({ error: null, result: { rows: [] } })
  })

  it('a query that is too heavy is not repeated for ever', async () => {
    const { read } = store(new EngineError(504, 'query_timeout', 'slow'))
    read.mockRejectedValue(new EngineError(504, 'query_timeout', 'slow'))
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('a refusal is not retried', async () => {
    const { read } = store(new EngineError(403, 'permission_denied', 'no'))
    await vi.advanceTimersByTimeAsync(120_000)
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('piece of a version that is gone', () => {
  const missing = new TypeError('Importing a module script failed.')
  const page = (entry: string) => new Response(`<html><head><script type="module" src="${entry}"></script></head></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  const answers = (answer: () => Response) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer())

  beforeEach(() => {
    document.head.innerHTML = '<script type="module" src="/assets/index-old.js"></script>'
  })
  afterEach(() => {
    document.head.innerHTML = ''
  })

  it('reloads only once and not for other errors', async () => {
    answers(() => page('/assets/index-new.js'))
    let reloads = 0
    const tried = (error: Error) => reloadIfStale(error, () => reloads > 0, () => void (reloads += 1))
    expect(await tried(new Error('x is undefined'))).toBe(false)
    expect(await tried(missing)).toBe(true)
    expect(await tried(missing)).toBe(false)
    expect(reloads).toBe(1)
  })

  it('does not reload if the server does not answer the page, or answers the same version', async () => {
    const reload = vi.fn()
    const tried = () => reloadIfStale(missing, () => false, reload)
    answers(() => Response.json({ error: { code: 'internal_error' } }, { status: 500 }))
    await tried()
    answers(() => {
      throw new TypeError('fetch failed')
    })
    await tried()
    answers(() => Response.json({}))
    await tried()
    answers(() => page('/assets/index-old.js'))
    await tried()
    expect(reload).not.toHaveBeenCalled()
  })
})
