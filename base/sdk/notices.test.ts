import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { EngineError } from './errors'
import { notices, noticeRule, watchNotices, type Notice, type NoticeStatus } from './index'

const until = async (condition: () => boolean, ms = 2000) => {
  const start = Date.now()
  while (!condition()) {
    if (Date.now() - start > ms) throw new Error('timeout esperando la condición')
    await new Promise((r) => setTimeout(r, 5))
  }
}

const caught = async (p: Promise<unknown>): Promise<unknown> => p.then(() => { throw new Error('no falló') }, (x: unknown) => x)

describe('notices · SDK', () => {
  it('the caller\'s notice stream delivers each notice and, after a drop, resumes from the last one without repeating or losing any', async () => {
    const fake = new FakeEngine()
    const got: Notice[] = []
    const statuses: NoticeStatus[] = []
    const stop = watchNotices(fake.client(), fake.appId, { onNotice: (n) => got.push(n), onStatus: (s) => statuses.push(s) }, { retryMs: { min: 5, max: 20 } })
    await until(() => fake.noticeStreams.length === 1)
    // With no `after` and no notice to see, the stream opens from now (without `after`: it replays nothing).
    expect(fake.noticeStreams[0]!.after).toBeNull()
    fake.addNotice({ label: 'Order 7', record: 7 })
    await until(() => got.length === 1)
    expect(got[0]).toMatchObject({ id: 1, record: 7, label: 'Order 7', kind: 'auto' })
    const req = fake.requests.at(-1)!
    expect([req.method, req.path]).toEqual(['GET', '/v1/apps/my_app/notices/stream'])

    // Drop: what came out while there was no stream arrives on return, because it is requested from the last one seen.
    fake.dropStreams()
    fake.addNotice({ kind: 'manual', event: null, counts: null, text: 'Check it', from: { by: 'person:101', name: 'Ana' } })
    await until(() => fake.noticeStreams.length === 2)
    expect(fake.noticeStreams[1]!.after).toBe('1')
    await until(() => got.length === 2)
    expect(got[1]).toMatchObject({ id: 2, kind: 'manual', text: 'Check it' })
    expect(statuses).toContain('down')
    stop()
  })

  it('a drop before the first notice does not lose those that come out while it is down either', async () => {
    const fake = new FakeEngine()
    fake.addNotice({ record: 1 })
    const got: Notice[] = []
    const stop = watchNotices(fake.client(), fake.appId, { onNotice: (n) => got.push(n) }, { retryMs: { min: 5, max: 20 } })
    await until(() => fake.noticeStreams.length === 1)
    // The one that already existed is not new: it does not arrive.
    expect(fake.noticeStreams[0]!.after).toBe('1')
    fake.dropStreams()
    fake.addNotice({ record: 2 })
    await until(() => fake.noticeStreams.length === 2)
    expect(fake.noticeStreams[1]!.after).toBe('1')
    await until(() => got.length === 1)
    expect(got.map((n) => n.record)).toEqual([2])
    stop()
  })

  it('without `after` it never replays old notices: if the caller sees none, it continues from now and an early drop replays only those that came out afterwards', async () => {
    const fake = new FakeEngine()
    // Three old notices from screens the page does not see: its list (trimmed by the engine) does not include them.
    for (const record of [1, 2, 3]) fake.addNotice({ record })
    const real = fake.client()
    const page = Object.create(real) as typeof real
    let visible: Notice[] = []
    page.listNotices = async (_app: string, limit?: number) => visible.slice(0, limit ?? 50)
    const got: Notice[] = []
    const stop = watchNotices(page, fake.appId, { onNotice: (n) => got.push(n) }, { retryMs: { min: 5, max: 20 } })
    await until(() => fake.noticeStreams.length === 1)
    expect(fake.noticeStreams[0]!.after).toBeNull()
    await new Promise((r) => setTimeout(r, 30))
    expect(got).toEqual([])

    // Drop before the first notice: the one that came out while it was down (and which it now sees) arrives; the old ones never do.
    fake.dropStreams()
    const missed = fake.addNotice({ record: 4 })
    visible = [missed]
    await until(() => fake.noticeStreams.length === 2)
    expect(fake.noticeStreams[1]!.after).toBe(String(missed.id))
    await until(() => got.length === 1)
    fake.addNotice({ record: 5 })
    await until(() => got.length === 2)
    expect(got.map((n) => n.record)).toEqual([4, 5])
    stop()
  })

  it('if the engine rejects the stream (no access, no notices) it says so with its error and does not retry; a network drop is reported and retried', async () => {
    const fake = new FakeEngine()
    const real = fake.client()
    const refused = Object.create(real) as typeof real
    let opens = 0
    refused.streamNotices = async function* () {
      opens += 1
      throw new EngineError(403, 'permission_denied', 'No access to notices.')
    }
    const errors: unknown[] = []
    const statuses: NoticeStatus[] = []
    const stop = watchNotices(refused, fake.appId, { onNotice: () => undefined, onStatus: (s) => statuses.push(s), onError: (e) => errors.push(e) }, { retryMs: { min: 1, max: 1 } })
    await until(() => statuses.includes('stopped'))
    await new Promise((r) => setTimeout(r, 30))
    expect(opens).toBe(1)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({ status: 403, code: 'permission_denied' })
    stop()

    const flaky = Object.create(real) as typeof real
    let tries = 0
    flaky.streamNotices = async function* () {
      tries += 1
      throw new EngineError(0, 'unreachable', 'The engine did not answer.')
    }
    const seen: unknown[] = []
    const stopFlaky = watchNotices(flaky, fake.appId, { onNotice: () => undefined, onError: (e) => seen.push(e) }, { retryMs: { min: 1, max: 1 } })
    await until(() => tries >= 3)
    stopFlaky()
    expect(seen.length).toBeGreaterThanOrEqual(2)
    expect(seen[0]).toMatchObject({ code: 'unreachable' })
  })

  it('list, recipients and manual notice go to their routes; the engine rules arrive with their name', async () => {
    const fake = new FakeEngine()
    fake.addNotice({ record: 1 })
    fake.addNotice({ record: 2 })
    fake.noticeRecipients = [{ to: 'owner', name: 'App owner' }, { to: 'person:102', name: 'Beto' }]
    const api = notices(fake.client(), fake.appId)

    const list = await api.list(1)
    expect(list.map((n) => n.record)).toEqual([2])
    expect(fake.requests.at(-1)!.path).toBe('/v1/apps/my_app/notices')
    expect(fake.requests.at(-1)!.query.get('limit')).toBe('1')

    expect(await api.recipients('app.notes', 1)).toEqual(fake.noticeRecipients)
    const r = fake.requests.at(-1)!
    expect([r.path, r.query.get('screen'), r.query.get('record')]).toEqual(['/v1/apps/my_app/notices/recipients', 'app.notes', '1'])

    const results = await api.send({ screen: 'app.notes', record: 1, to: ['person:102', 'person:999'], text: 'Look' })
    expect(results).toEqual([{ to: 'person:102', result: 'sent' }, { to: 'person:999', result: 'unknown' }])
    expect(fake.sentNotices).toEqual([{ screen: 'app.notes', record: 1, to: ['person:102', 'person:999'], text: 'Look' }])

    const e = await caught(api.send({ screen: 'app.notes', record: 1, to: ['owner'], text: 'x'.repeat(141) }))
    expect(noticeRule(e)).toBe('notice_text_too_long')
  })
})
