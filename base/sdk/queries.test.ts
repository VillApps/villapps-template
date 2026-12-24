import { describe, expect, it, vi } from 'vitest'
import { FakeEngine, FakeQueryError } from '../testing/fake-engine'
import { EngineClient, QueryStore, queryKey } from './index'

const until = async (condition: () => boolean, ms = 2000) => {
  const start = Date.now()
  while (!condition()) {
    if (Date.now() - start > ms) throw new Error('timeout esperando la condición')
    await new Promise((r) => setTimeout(r, 5))
  }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

function storeFor(fake: FakeEngine, minRefetchMs = 30) {
  const atoms = () => fake.atoms
  return new QueryStore({
    client: fake.client(),
    app: fake.appId,
    tablesOf: (id) => atoms().find((a) => a.kind === 'query' && a.id === id)?.query?.tables_read ?? null,
    limits: () => ({ minRefetchMs, maxQueries: 32 }),
  })
}

describe('sdk · queries', () => {
  it('runs a query with its parameters by name and reads typed columns and rows', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 3 })
    fake.insert('notes', { title: 'b', status: 'done', priority: 1 })
    const client = fake.client()
    const all = await client.runQuery('my_app', 'app.notes_by_status')
    expect(all.columns).toEqual([{ name: 'status', type: 'text' }, { name: 'total', type: 'integer' }])
    expect(all.rows).toEqual([['done', 1], ['open', 1]])
    expect(all.truncated).toBe(false)
    expect(fake.requests.at(-1)).toMatchObject({ method: 'POST', path: '/v1/apps/my_app/queries/app.notes_by_status/run' })
    expect(fake.requests.at(-1)!.body).toBeUndefined()

    const high = await client.runQuery('my_app', 'app.notes_by_status', { min_priority: 2 })
    expect(high.rows).toEqual([['open', 1]])
    expect(fake.requests.at(-1)!.body).toEqual({ params: { min_priority: 2 } })
  })

  it('a query error comes out with its code, rule and the address intact', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    await expect(client.runQuery('my_app', 'app.no_existe')).rejects.toMatchObject({ status: 404, code: 'not_found' })
    const bad = await client.runQuery('my_app', 'app.notes_by_status', { min_priority: 1.5 }).catch((e) => e)
    expect(bad).toMatchObject({ status: 422, code: 'query_failed' })
    expect(bad.details[0].rule).toBe('param_type')
  })

  it('reads several queries in a single call, in the requested order', async () => {
    const fake = new FakeEngine()
    fake.insert('tags', { name: 'urgente' })
    const snapshot = await fake.client().readSnapshot('my_app', [{ id: 'app.tag_names' }, { id: 'app.notes_by_status', params: { min_priority: 0 } }])
    expect(snapshot!.results.map((r) => r.id)).toEqual(['app.tag_names', 'app.notes_by_status'])
    expect(snapshot!.results[0]!.rows).toEqual([['urgente']])
    expect(snapshot!.etag).not.toBe('')
    expect(fake.requests.filter((r) => r.path.endsWith('/read'))).toHaveLength(1)
    expect(fake.requests.at(-1)!.body).toEqual({ queries: [{ id: 'app.tag_names' }, { id: 'app.notes_by_status', params: { min_priority: 0 } }] })
  })

  it('with the etag of the previous read it answers null if nothing changed (304)', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const first = await client.readSnapshot('my_app', [{ id: 'app.tag_names' }])
    expect(await client.readSnapshot('my_app', [{ id: 'app.tag_names' }], { etag: first!.etag })).toBeNull()
    expect(fake.requests.at(-1)!.headers.get('If-None-Match')).toBe(first!.etag)
    fake.notify({ tables: ['tags'] })
    fake.insert('tags', { name: 'nueva' })
    expect(await client.readSnapshot('my_app', [{ id: 'app.tag_names' }], { etag: first!.etag })).not.toBeNull()
  })

  it('if a query fails during the read, the error carries its position', async () => {
    const fake = new FakeEngine()
    const error = await fake.client().readSnapshot('my_app', [{ id: 'app.tag_names' }, { id: 'app.nada' }]).catch((e) => e)
    expect(error).toMatchObject({ status: 404 })
    expect(error.details[0].index).toBe(1)
  })
})

describe('sdk · query store', () => {
  it('what is requested at the same time travels in a single read', async () => {
    const fake = new FakeEngine()
    const store = storeFor(fake)
    const off = [store.subscribe('app.notes_by_status', undefined, () => {}), store.subscribe('app.tag_names', undefined, () => {})]
    await until(() => !store.getState('app.tag_names').loading && !store.getState('app.notes_by_status').loading)
    expect(fake.reads).toHaveLength(1)
    expect(fake.reads[0]!.map((q) => q.id)).toEqual(['app.notes_by_status', 'app.tag_names'])
    off.forEach((f) => f())
  })

  it('two subscriptions to the same thing (even if the parameters come in another order) share a read', async () => {
    const fake = new FakeEngine()
    const store = storeFor(fake)
    expect(queryKey('q', { a: 1, b: 2 })).toBe(queryKey('q', { b: 2, a: 1 }))
    expect(queryKey('q', { a: undefined as never })).toBe(queryKey('q'))
    const a = store.subscribe('app.notes_by_status', { min_priority: 1 }, () => {})
    const b = store.subscribe('app.notes_by_status', { min_priority: 1 }, () => {})
    await until(() => !store.getState('app.notes_by_status', { min_priority: 1 }).loading)
    expect(fake.reads[0]).toHaveLength(1)
    expect(store.size).toBe(1)
    a()
    expect(store.size).toBe(1)
    b()
    expect(store.size).toBe(0)
  })

  it('a change notice re-reads only what reads those tables, and not before the minimum interval', async () => {
    const fake = new FakeEngine()
    const store = storeFor(fake, 120)
    const offA = store.subscribe('app.notes_by_status', undefined, () => {})
    const offB = store.subscribe('app.tag_names', undefined, () => {})
    await until(() => fake.reads.length === 1 && !store.getState('app.tag_names').loading)
    const firstAt = Date.now()

    fake.insert('notes', { title: 'x', status: 'open' })
    store.notifyChange({ tables: ['notes'], atoms_changed: false })
    await until(() => fake.reads.length === 2)
    expect(fake.reads[1]!.map((q) => q.id)).toEqual(['app.notes_by_status'])
    expect(Date.now() - firstAt).toBeGreaterThanOrEqual(100)
    await until(() => store.getState('app.notes_by_status').result?.rows.length === 1)
    expect(store.getState('app.tag_names').result?.rows).toEqual([])

    // A table that none of them reads re-reads nothing.
    store.notifyChange({ tables: ['secret'], atoms_changed: false })
    await pause(200)
    expect(fake.reads).toHaveLength(2)
    offA()
    offB()
  })

  it('several consecutive notices are merged into one re-read', async () => {
    const fake = new FakeEngine()
    const store = storeFor(fake, 60)
    const off = store.subscribe('app.notes_by_status', undefined, () => {})
    await until(() => fake.reads.length === 1 && !store.getState('app.notes_by_status').loading)
    for (let i = 0; i < 5; i++) {
      fake.insert('notes', { title: String(i), status: 'open' })
      store.notifyChange({ tables: ['notes'], atoms_changed: false })
    }
    await until(() => fake.reads.length === 2)
    await pause(150)
    expect(fake.reads).toHaveLength(2)
    expect(store.getState('app.notes_by_status').result?.rows).toEqual([['open', 5]])
    off()
  })

  it('a notice that arrives while reading leaves another read pending, not a stale response', async () => {
    const fake = new FakeEngine()
    const store = storeFor(fake, 10)
    const off = store.subscribe('app.notes_by_status', undefined, () => {})
    await until(() => fake.reads.length === 1 && !store.getState('app.notes_by_status').loading)
    fake.insert('notes', { title: '1', status: 'open' })
    store.notifyChange({ tables: ['notes'], atoms_changed: false })
    await until(() => fake.reads.length === 2)
    fake.insert('notes', { title: '2', status: 'open' })
    store.notifyChange({ tables: ['notes'], atoms_changed: false })
    await until(() => (store.getState('app.notes_by_status').result?.rows[0] as unknown[] | undefined)?.[1] === 2)
    off()
  })

  it('an atom change or a resync re-reads everything being listened to', async () => {
    const fake = new FakeEngine()
    const store = storeFor(fake, 10)
    const offA = store.subscribe('app.notes_by_status', undefined, () => {})
    const offB = store.subscribe('app.tag_names', undefined, () => {})
    await until(() => fake.reads.length === 1 && !store.getState('app.tag_names').loading)
    store.notifyChange({ tables: [], atoms_changed: true })
    await until(() => fake.reads.length === 2)
    expect(fake.reads[1]).toHaveLength(2)
    store.notifyResync()
    await until(() => fake.reads.length === 3)
    expect(fake.reads[2]).toHaveLength(2)
    offA()
    offB()
  })

  it('a query that is not known is re-read on any table change', async () => {
    const fake = new FakeEngine()
    const store = new QueryStore({ client: fake.client(), app: 'my_app', tablesOf: () => null, limits: () => ({ minRefetchMs: 10 }) })
    const off = store.subscribe('app.tag_names', undefined, () => {})
    await until(() => fake.reads.length === 1)
    store.notifyChange({ tables: ['loquesea'], atoms_changed: false })
    await until(() => fake.reads.length === 2)
    off()
  })

  it('a query that fails alone does not take down the others: it keeps its error and the others are read', async () => {
    const fake = new FakeEngine()
    fake.defineQuery({ id: 'app.rota', tablesRead: ['notes'], columns: [{ name: 'x', type: 'text' }], run: () => { throw new FakeQueryError(403, 'permission_denied', 'denied_columns', 'Denied fields in notes: cost.') } })
    const store = storeFor(fake)
    const offs = ['app.tag_names', 'app.rota', 'app.notes_by_status'].map((id) => store.subscribe(id, undefined, () => {}))
    await until(() => ['app.tag_names', 'app.rota', 'app.notes_by_status'].every((id) => !store.getState(id).loading))
    expect(store.getState('app.rota').error).toMatchObject({ status: 403, code: 'permission_denied' })
    expect(store.getState('app.rota').error!.details[0]!.rule).toBe('denied_columns')
    expect(store.getState('app.tag_names').error).toBeNull()
    expect(store.getState('app.tag_names').result).not.toBeNull()
    expect(store.getState('app.notes_by_status').result).not.toBeNull()
    expect(fake.reads).toHaveLength(2)
    expect(fake.reads[1]!.map((q) => q.id)).toEqual(['app.tag_names', 'app.notes_by_status'])
    offs.forEach((f) => f())
  })

  it('if a re-read fails it keeps the last good result next to the error, and refetch tries again', async () => {
    const fake = new FakeEngine()
    let broken = false
    fake.defineQuery({ id: 'app.a_veces', tablesRead: ['tags'], columns: [{ name: 'n', type: 'integer' }], run: () => { if (broken) throw new FakeQueryError(504, 'query_timeout', 'timeout', 'Too slow.'); return [[1]] } })
    const store = storeFor(fake, 10)
    const off = store.subscribe('app.a_veces', undefined, () => {})
    await until(() => store.getState('app.a_veces').result !== null)
    broken = true
    store.notifyChange({ tables: ['tags'], atoms_changed: false })
    await until(() => store.getState('app.a_veces').error !== null)
    expect(store.getState('app.a_veces').result?.rows).toEqual([[1]])
    broken = false
    store.refetch('app.a_veces')
    await until(() => store.getState('app.a_veces').error === null)
    off()
  })

  it('if the engine does not answer, all of them end up with the connection error', async () => {
    const store = new QueryStore({
      client: new EngineClient({ door: 'http://127.0.0.1:1', token: 'x', fetch: () => Promise.reject(new TypeError('fetch failed')) }),
      app: 'my_app',
      tablesOf: () => [],
    })
    const off = store.subscribe('app.tag_names', undefined, () => {})
    await until(() => store.getState('app.tag_names').error !== null)
    expect(store.getState('app.tag_names').error).toMatchObject({ status: 0, code: 'unreachable' })
    off()
  })

  it('a read that never answers ends as unreachable and does not stop the next ones', async () => {
    const fake = new FakeEngine()
    let hang = true
    let hungSignal: AbortSignal | null | undefined
    const real = fake.fetch
    const fetchHanging: typeof fetch = (input, init) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (hang && path.endsWith('/read')) {
        hang = false
        hungSignal = init?.signal
        // It never answers, not even when cut.
        return new Promise<Response>(() => {})
      }
      return real(input, init)
    }
    const store = new QueryStore({
      client: new EngineClient({ door: fake.door, token: fake.token, fetch: fetchHanging }),
      app: fake.appId,
      tablesOf: (id) => fake.atoms.find((a) => a.kind === 'query' && a.id === id)?.query?.tables_read ?? null,
      limits: () => ({ minRefetchMs: 10, maxQueries: 32 }),
      readWaitMs: 100,
    })
    const off = store.subscribe('app.notes_by_status', undefined, () => {})
    await until(() => store.getState('app.notes_by_status').error !== null)
    expect(store.getState('app.notes_by_status').error).toMatchObject({ status: 0, code: 'unreachable' })
    expect(hungSignal?.aborted).toBe(true)
    fake.insert('notes', { title: 'x', status: 'open' })
    store.notifyChange({ tables: ['notes'], atoms_changed: false })
    await until(() => store.getState('app.notes_by_status').result?.rows.length === 1)
    expect(store.getState('app.notes_by_status').error).toBeNull()
    off()
  })

  it('uses the app deadline above three minutes and honors a subsequent reduction', async () => {
    vi.useFakeTimers()
    try {
      const fake = new FakeEngine()
      fake.queryMaxRows = 10_001
      fake.defineQuery({
        id: 'app.odoo', tablesRead: ['notes'], columns: [{ name: 'id', type: 'integer' }],
        run: () => Array.from({ length: 10_001 }, (_, index) => [index + 1]),
      })
      let timeout = 185_000
      const slow: typeof fetch = async (input, init) => {
        if (new URL(String(input instanceof Request ? input.url : input)).pathname.endsWith('/read')) {
          await new Promise((resolve) => setTimeout(resolve, 181_000))
        }
        return fake.fetch(input, init)
      }
      const store = new QueryStore({
        client: new EngineClient({ door: fake.door, token: fake.token, fetch: slow }),
        app: fake.appId,
        tablesOf: () => ['notes'],
        limits: () => ({ queryTimeoutMs: timeout }),
      })
      const id = 'app.odoo'
      const off = store.subscribe(id, undefined, () => {})
      await vi.advanceTimersByTimeAsync(182_000)
      expect(store.getState(id).error).toBeNull()
      const result = store.getState(id).result
      expect(result?.truncated).toBe(false)
      expect(result?.rows).toHaveLength(10_001)
      expect(new Set(result!.rows.map((row) => row[0])).size).toBe(10_001)
      timeout = 5_000
      store.notifyChange({ tables: ['notes'], atoms_changed: false })
      await vi.advanceTimersByTimeAsync(21_000)
      expect(store.getState(id).error?.code).toBe('unreachable')
      off()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a read with several slow but legal queries is not cut, and one that never answers still ends', async () => {
    vi.useFakeTimers()
    try {
      const fake = new FakeEngine()
      let hang = false
      const fetchSlow: typeof fetch = async (input, init) => {
        const path = new URL(String(input instanceof Request ? input.url : input)).pathname
        if (path.endsWith('/read')) {
          // It never answers, not even when cut.
          if (hang) return new Promise<Response>(() => {})
          // Four queries of 4.5 s each, within the 5 s cap of each one: 18 s in total.
          await new Promise((r) => setTimeout(r, 18_000))
        }
        return fake.fetch(input, init)
      }
      const store = new QueryStore({
        client: new EngineClient({ door: fake.door, token: fake.token, fetch: fetchSlow }),
        app: fake.appId,
        tablesOf: (id) => fake.atoms.find((a) => a.kind === 'query' && a.id === id)?.query?.tables_read ?? null,
        limits: () => ({ minRefetchMs: 10, maxQueries: 32, queryTimeoutMs: 5_000 }),
      })
      const priorities = [1, 2, 3, 4]
      const offs = priorities.map((n) => store.subscribe('app.notes_by_status', { min_priority: n }, () => {}))
      const states = () => priorities.map((n) => store.getState('app.notes_by_status', { min_priority: n }))
      await vi.advanceTimersByTimeAsync(19_000)
      expect(fake.reads.map((r) => r.length)).toEqual([4])
      expect(states().every((s) => s.result !== null && s.error === null)).toBe(true)
      // A hung read is cut at most after 4 × 5 s + 15 s.
      hang = true
      fake.insert('notes', { title: 'x', status: 'open', priority: 5 })
      store.notifyChange({ tables: ['notes'], atoms_changed: false })
      await vi.advanceTimersByTimeAsync(36_000)
      expect(states().every((s) => s.error?.code === 'unreachable' && !s.refreshing)).toBe(true)
      offs.forEach((f) => f())
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not read in blocks larger than the maximum the engine announces', async () => {
    const fake = new FakeEngine()
    const store = new QueryStore({ client: fake.client(), app: 'my_app', tablesOf: () => null, limits: () => ({ minRefetchMs: 10, maxQueries: 2 }) })
    const offs = [1, 2, 3, 4, 5].map((n) => store.subscribe('app.notes_by_status', { min_priority: n }, () => {}))
    await until(() => [1, 2, 3, 4, 5].every((n) => !store.getState('app.notes_by_status', { min_priority: n }).loading))
    expect(fake.reads.map((r) => r.length)).toEqual([2, 2, 1])
    offs.forEach((f) => f())
  })
})
