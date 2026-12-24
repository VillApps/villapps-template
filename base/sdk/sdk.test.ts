import { describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { EngineClient, EngineError, readEventStream, readWindowSession, watchChanges } from './index'

const streamOf = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })

const collect = async (stream: ReadableStream<Uint8Array>) => {
  const events = []
  for await (const event of readEventStream(stream)) events.push(event)
  return events
}

const until = async (condition: () => boolean, ms = 2000) => {
  const start = Date.now()
  while (!condition()) {
    if (Date.now() - start > ms) throw new Error('timeout esperando la condición')
    await new Promise((r) => setTimeout(r, 5))
  }
}

describe('sdk · who you are (me)', () => {
  it('reads GET …/me with the session and returns the caller as the engine states it', async () => {
    const fake = new FakeEngine()
    fake.me = { app: 'my_app', door: 'network', via: 'app_page', group: 'captura', person: { account: '42', name: 'Ana' }, client: null, account_linked: true }
    expect(await fake.client().me('my_app')).toEqual(fake.me)
    const request = fake.requests.at(-1)!
    expect([request.method, request.path, request.headers.get('Authorization')]).toEqual(['GET', '/v1/apps/my_app/me', 'Bearer fake-session'])
  })

  it('the audit log is filtered by person, client and action', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ actor: { group: 'captura', via: 'app_page', door: 'network', person: { account: '42', name: 'Ana' } }, action: 'update' })
    fake.addAudit({ actor: { group: 'ai', via: 'control_channel', client: { name: 'Mi cliente', registered: true } }, action: 'create' })
    const ids = async (params: Parameters<EngineClient['listAudit']>[1]) => (await fake.client().listAudit('my_app', params)).entries.map((e) => e.id)
    expect(await ids({ person: '42' })).toEqual([1])
    expect(await ids({ client: 'Mi cliente' })).toEqual([2])
    expect(await ids({ action: 'create' })).toEqual([2])
    expect(await ids({})).toEqual([2, 1])
  })
})

describe('sdk · client', () => {
  it('sends the session and the language in headers, never in the address', async () => {
    const fake = new FakeEngine()
    await fake.client('es').getEngine()
    const request = fake.requests[0]!
    expect(request.headers.get('Authorization')).toBe('Bearer fake-session')
    expect(request.headers.get('Accept-Language')).toBe('es')
    expect(request.path).toBe('/v1')
    expect(request.query.toString()).toBe('')
  })

  it('encodes search, filter, order, limit and cursor when listing', async () => {
    const fake = new FakeEngine()
    await fake.client().listRecords('my_app', 'app.notes', { search: '#12', filter: [{ field: 'status', op: 'eq', value: 'open' }], order: '-id', limit: 5, cursor: 'abc' })
    const q = fake.requests[0]!.query
    expect(q.get('search')).toBe('#12')
    expect(JSON.parse(q.get('filter')!)).toEqual([{ field: 'status', op: 'eq', value: 'open' }])
    expect(q.get('order')).toBe('-id')
    expect(q.get('limit')).toBe('5')
    expect(q.get('cursor')).toBe('abc')
  })

  it('an engine error comes out with its code, message and details (field and rule)', async () => {
    const fake = new FakeEngine()
    const error = await fake.client().createRecord('my_app', 'app.notes', { priority: 9 }).catch((e) => e)
    expect(error).toBeInstanceOf(EngineError)
    expect(error.status).toBe(422)
    expect(error.code).toBe('validation_failed')
    expect(error.detailsByField().get('title')?.[0]?.rule).toBe('required')
    expect(error.detailsByField().get('priority')?.[0]?.rule).toBe('max')
  })

  it('a wrong session is 401 unauthenticated', async () => {
    const fake = new FakeEngine()
    const client = new EngineClient({ door: fake.door, token: 'otra', fetch: fake.fetch })
    await expect(client.getEngine()).rejects.toMatchObject({ status: 401, code: 'unauthenticated' })
  })

  it('if the engine does not answer, the error says there is no connection (status 0)', async () => {
    const client = new EngineClient({ door: 'http://127.0.0.1:1', token: 'x', fetch: () => Promise.reject(new TypeError('fetch failed')) })
    await expect(client.getEngine()).rejects.toMatchObject({ status: 0, code: 'unreachable' })
  })

  it('creates, edits with expect_updated_at, reads and deletes', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const created = await client.createRecord('my_app', 'app.notes', { title: 'Uno' })
    expect(created.record.status).toBe('open')
    const updated = await client.updateRecord('my_app', 'app.notes', created.record.id, { title: 'Dos' }, created.record.updated_at)
    expect(updated.record.title).toBe('Dos')
    expect(fake.requests.at(-1)!.body).toMatchObject({ expect_updated_at: created.record.updated_at })
    expect((await client.getRecord('my_app', 'app.notes', created.record.id)).record.title).toBe('Dos')
    await expect(client.updateRecord('my_app', 'app.notes', created.record.id, { title: 'Tres' }, created.record.updated_at)).rejects.toMatchObject({ status: 412 })
    expect(await client.deleteRecord('my_app', 'app.notes', created.record.id)).toEqual({ id: created.record.id })
  })

  it('asks to open an engine screen without reading anything from it', async () => {
    const fake = new FakeEngine()
    expect(await fake.client().openPanel('my_app', 'record', { screen: 'app.notes', record: 3 })).toBe(true)
    expect(fake.requests[0]).toMatchObject({ method: 'POST', path: '/v1/apps/my_app/panels/record/open', body: { screen: 'app.notes', record: 3 } })
  })
})

describe('sdk · audit log', () => {
  it('reads the audit log by pages, most recent first, and encodes its filters', async () => {
    const fake = new FakeEngine()
    fake.autoNotify = false
    for (let i = 1; i <= 5; i++) fake.addAudit({ record: i })
    fake.addAudit({ actor: { group: 'owner', via: 'app_page' }, screen: 'app.tags', record: 9 })
    const client = fake.client()
    const first = await client.listAudit('my_app', { limit: 4 })
    expect(first.entries.map((e) => e.id)).toEqual([6, 5, 4, 3])
    expect(first.entries[0]!.actor).toEqual({ group: 'owner', via: 'app_page' })
    expect(first.next_cursor).not.toBeNull()
    const second = await client.listAudit('my_app', { limit: 4, cursor: first.next_cursor! })
    expect(second.entries.map((e) => e.id)).toEqual([2, 1])
    expect(second.next_cursor).toBeNull()
    const q = fake.requests.find((r) => r.path.endsWith('/audit') && r.query.get('cursor'))!.query
    expect(q.get('limit')).toBe('4')
    expect(q.get('cursor')).toBe(first.next_cursor)

    const filtered = await client.listAudit('my_app', { group: 'ai', screen: 'app.notes', record: 3, since: '2026-11-22T17:00:00.000Z' })
    expect(filtered.entries.map((e) => e.id)).toEqual([3])
    const sent = fake.requests[fake.requests.length - 1]!.query
    expect(Object.fromEntries(sent.entries())).toEqual({ group: 'ai', screen: 'app.notes', record: '3', since: '2026-11-22T17:00:00.000Z' })
    expect(fake.requests[fake.requests.length - 1]!.path).toBe('/v1/apps/my_app/audit')
  })

  it('an engine error when reading the audit log comes out with its code', async () => {
    const fake = new FakeEngine()
    fake.auditFailure = { status: 403, code: 'permission_denied', message: 'No audit for you.' }
    const error = await fake.client().listAudit('my_app').catch((e) => e)
    expect(error).toBeInstanceOf(EngineError)
    expect(error.code).toBe('permission_denied')
  })
})

describe('sdk · event stream', () => {
  it('reads events split into chunks, comments, CRLF and multi-line data', async () => {
    const events = await collect(
      streamOf([': hola\n\nevent: cha', 'nge\r\nid: 4\r\ndata: {"seq":4,\n', 'data: "tables":["notes"]}\r\n\r\n', 'event: heartbeat\ndata: {"seq":4}\n\n']),
    )
    expect(events).toEqual([
      { event: 'change', id: '4', data: { seq: 4, tables: ['notes'] } },
      { event: 'heartbeat', id: null, data: { seq: 4 } },
    ])
  })
})

describe('sdk · following changes', () => {
  it('after a permanent rejection (403) it spaces attempts far apart; a cut (status 0) keeps the normal pace', async () => {
    for (const [status, many] of [[403, false], [0, true]] as const) {
      const fake = new FakeEngine()
      const client = Object.create(fake.client()) as ReturnType<typeof fake.client>
      let calls = 0
      // eslint-disable-next-line require-yield
      client.streamChanges = async function* () {
        calls += 1
        throw new EngineError(status, status === 0 ? 'unreachable' : 'permission_denied', 'no')
      }
      const stop = watchChanges(client, 'my_app', { onChange: vi.fn(), onResync: vi.fn() }, { retryMs: { min: 2, max: 5 }, rejectedRetryMs: 10_000 })
      await new Promise((r) => setTimeout(r, 150))
      stop()
      if (many) expect(calls).toBeGreaterThan(5)
      else expect(calls).toBe(1)
    }
  })

  it('delivers changes and resync, and resumes with Last-Event-ID after a drop', async () => {
    const fake = new FakeEngine()
    const changes: unknown[] = []
    const resyncs = vi.fn()
    const statuses: string[] = []
    const stop = watchChanges(fake.client(), 'my_app', { onChange: (e) => changes.push(e), onResync: resyncs, onStatus: (s) => statuses.push(s) }, { heartbeatSeconds: 15, retryMs: { min: 5, max: 20 } })
    await until(() => fake.streams.length === 1)
    fake.notify({ tables: ['notes'] })
    await until(() => changes.length === 1)
    expect(changes[0]).toMatchObject({ tables: ['notes'], atoms_changed: false })
    expect(fake.streams[0]!.lastEventId).toBeNull()

    fake.dropStreams()
    await until(() => fake.streams.length === 2)
    expect(fake.streams[1]!.lastEventId).toBe('1')
    expect(statuses).toContain('down')

    fake.resync()
    // One when opening the first stream (no id) and another for the engine's `resync`; the reopening with an id does not request its own.
    await until(() => resyncs.mock.calls.length === 2)
    stop()
  })

  it('if the stream goes quiet for more than twice the heartbeat, it closes and reopens it', async () => {
    const fake = new FakeEngine()
    const stop = watchChanges(fake.client(), 'my_app', { onChange: () => {}, onResync: () => {} }, { heartbeatSeconds: 0.05, retryMs: { min: 5, max: 10 } })
    await until(() => fake.streams.length >= 2, 3000)
    stop()
  })

  it('a heartbeat keeps the stream alive', async () => {
    const fake = new FakeEngine()
    const stop = watchChanges(fake.client(), 'my_app', { onChange: () => {}, onResync: () => {} }, { heartbeatSeconds: 0.2, retryMs: { min: 5, max: 10 } })
    await until(() => fake.streams.length === 1)
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 100))
      fake.heartbeat()
    }
    expect(fake.streams.length).toBe(1)
    stop()
  })
})

describe('sdk · following changes · re-read on open', () => {
  it('a stream that opens without Last-Event-ID asks to re-read everything once, and one that resumes with an id does not (the engine replays or signals resync)', async () => {
    const fake = new FakeEngine()
    const resyncs = vi.fn()
    const stop = watchChanges(fake.client(), 'my_app', { onChange: () => {}, onResync: resyncs }, { heartbeatSeconds: 15, retryMs: { min: 5, max: 20 } })
    await until(() => fake.streams.length === 1)
    await until(() => resyncs.mock.calls.length === 1)

    // A heartbeat carries no id: after it the drop still proves no continuity, and the reopening re-reads again, once.
    fake.heartbeat()
    fake.dropStreams()
    await until(() => fake.streams.length === 2)
    expect(fake.streams[1]!.lastEventId).toBeNull()
    await until(() => resyncs.mock.calls.length === 2)

    // With a notice seen, the reopening carries its id: there is no re-read of its own (if something was missed, the engine sends `resync`).
    fake.notify({ tables: ['notes'] })
    await new Promise((r) => setTimeout(r, 30))
    fake.dropStreams()
    await until(() => fake.streams.length === 3)
    expect(fake.streams[2]!.lastEventId).toBe('1')
    await new Promise((r) => setTimeout(r, 30))
    expect(resyncs).toHaveBeenCalledTimes(2)
    stop()
  })
})

describe('sdk · renewing the session without reloading', () => {
  const clean = () => {
    delete (window as { __VILLAPPS_SESSION__?: unknown }).__VILLAPPS_SESSION__
  }
  const authOf = (fake: FakeEngine) => fake.requests.map((r) => r.headers.get('Authorization'))

  it('takes the new session from the villapps:session event for every later request, and understands only well-formed ones from its app', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const stop = client.followSession({ app: 'my_app' })
    await client.getEngine()
    const next = fake.renewSession()
    fake.announceSession(next)
    expect(window.__VILLAPPS_SESSION__).toBe(next)
    await client.getEngine()
    expect(authOf(fake)).toEqual(['Bearer fake-session', 'Bearer fake-session-1'])

    // It ignores what is malformed and what belongs to another app: the session remains the last good one.
    window.dispatchEvent(new CustomEvent('villapps:session', { detail: { door: fake.door, token: 5, app: 'my_app' } }))
    window.dispatchEvent(new CustomEvent('villapps:session', { detail: { door: fake.door, token: 'otra-app', app: 'other' } }))
    window.dispatchEvent(new CustomEvent('villapps:session'))
    await client.getEngine()
    expect(authOf(fake).at(-1)).toBe('Bearer fake-session-1')

    stop()
    fake.announceSession(fake.renewSession())
    await expect(client.getEngine()).rejects.toMatchObject({ status: 401 })
    clean()
  })

  it('an in-flight request that fails because the window withdrew the old session is retried once with the new one (the new session was already there)', async () => {
    const fake = new FakeEngine()
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    let held = false
    const client = new EngineClient({
      door: fake.door,
      token: fake.token,
      fetch: async (input, init) => {
        if (!held) {
          held = true
          await gate
        }
        return fake.fetch(input, init)
      },
    })
    const stop = client.followSession()
    const pending = client.getEngine()
    await until(() => held)
    fake.announceSession(fake.renewSession())
    release()
    expect((await pending).engine.version).toBe('0.0.0-fake')
    expect(authOf(fake)).toEqual(['Bearer fake-session', 'Bearer fake-session-1'])
    stop()
    clean()
  })

  it('if the 401 arrives before the new session, it waits for it and retries once; if it does not arrive, the error comes out as is and without retries', async () => {
    const fake = new FakeEngine()
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    let held = false
    const client = new EngineClient({
      door: fake.door,
      token: fake.token,
      renewalWaitMs: 150,
      fetch: async (input, init) => {
        if (!held) {
          held = true
          await gate
        }
        return fake.fetch(input, init)
      },
    })
    const stop = client.followSession()
    const pending = client.getEngine()
    await until(() => held)
    const next = fake.renewSession()
    release()
    await until(() => fake.requests.length === 1)
    // The window signals a moment after the 401.
    fake.announceSession(next)
    expect((await pending).engine.version).toBe('0.0.0-fake')
    expect(authOf(fake)).toEqual(['Bearer fake-session', 'Bearer fake-session-1'])

    // Without a new session: a single attempt and the 401 comes out.
    fake.renewSession()
    const before = fake.requests.length
    await expect(client.getEngine()).rejects.toMatchObject({ status: 401, code: 'unauthenticated' })
    expect(fake.requests.length).toBe(before + 1)
    stop()
    clean()
  })

  it('the retry is a single one: if the new session does not work either, the 401 comes out', async () => {
    const fake = new FakeEngine()
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    let held = false
    const client = new EngineClient({
      door: fake.door,
      token: fake.token,
      fetch: async (input, init) => {
        if (!held) {
          held = true
          await gate
        }
        return fake.fetch(input, init)
      },
    })
    const stop = client.followSession()
    const pending = client.getEngine()
    await until(() => held)
    fake.renewSession()
    // The window delivers a session the engine does not recognise.
    fake.announceSession({ door: fake.door, token: 'inventada', app: 'my_app' })
    release()
    await expect(pending).rejects.toMatchObject({ status: 401, code: 'unauthenticated' })
    expect(authOf(fake)).toEqual(['Bearer fake-session', 'Bearer inventada'])
    stop()
    clean()
  })

  it('the change stream reopens with the new session and the same Last-Event-ID, without going through "down" or asking to re-read', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const stopFollowing = client.followSession()
    const statuses: string[] = []
    const resyncs = vi.fn()
    const stop = watchChanges(client, 'my_app', { onChange: () => {}, onResync: resyncs, onStatus: (s) => statuses.push(s) }, { heartbeatSeconds: 15, retryMs: { min: 5000, max: 5000 } })
    await until(() => fake.streams.length === 1)
    fake.notify({ tables: ['notes'] })
    await until(() => resyncs.mock.calls.length === 1)
    await new Promise((r) => setTimeout(r, 20))
    statuses.length = 0

    // The window signals before the engine cuts the old stream (with a 5 s wait, only the signal can reopen it now).
    const next = fake.renewSession()
    fake.announceSession(next)
    await until(() => fake.streams.length === 2)
    expect(fake.streams[1]).toEqual({ lastEventId: '1', token: 'fake-session-1' })
    expect(statuses).not.toContain('down')
    expect(resyncs).toHaveBeenCalledTimes(1)
    stop()
    stopFollowing()
    clean()
  })

  it('if the engine cuts the old stream before the signal arrives, the retry wait is interrupted by the new session', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    client.followSession()
    const stop = watchChanges(client, 'my_app', { onChange: () => {}, onResync: () => {} }, { heartbeatSeconds: 15, retryMs: { min: 5000, max: 5000 } })
    await until(() => fake.streams.length === 1)
    const next = fake.renewSession()
    await new Promise((r) => setTimeout(r, 30))
    fake.announceSession(next)
    await until(() => fake.streams.length === 2, 1000)
    expect(fake.streams[1]!.token).toBe('fake-session-1')
    stop()
    clean()
  })
})

describe('sdk · session', () => {
  it('reads the session the window left in memory and does not write it to any storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const session = readWindowSession({ __VILLAPPS_SESSION__: { door: 'http://127.0.0.1:41000/', token: 't', app: 'my_app' } })
    expect(session).toEqual({ door: 'http://127.0.0.1:41000', token: 't', app: 'my_app', language: undefined })
    expect(setItem).not.toHaveBeenCalled()
    expect(document.cookie).toBe('')
    setItem.mockRestore()
  })

  it('takes the remembered menu only as a true flag', () => {
    const read = (menu_collapsed: unknown) => readWindowSession({ __VILLAPPS_SESSION__: { door: 'http://127.0.0.1:41000', token: 't', app: 'my_app', menu_collapsed } as never })
    expect(read(true)).toHaveProperty('menu_collapsed', true)
    for (const other of [false, 'true', 1, undefined]) expect(read(other)).not.toHaveProperty('menu_collapsed')
  })

  it('without a window session there is no client', () => {
    expect(readWindowSession({})).toBeNull()
    expect(readWindowSession({ __VILLAPPS_SESSION__: { door: 1, token: 't', app: 'a' } as never })).toBeNull()
  })
})
