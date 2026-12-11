import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { EngineError, live, LIVE_POLL_MAX_MS, liveHeader, livePollWait, liveRule, liveSaveRefused, newHolder, PAGE_LIVE_KINDS } from './index'

const caught = async (p: Promise<unknown>): Promise<unknown> => p.then(() => { throw new Error('no falló') }, (x: unknown) => x)
const photo = { screen: 'app.notes', field: 'title', kind: 'code' as const }

describe('live capture · SDK', () => {
  it('the holder is a lowercase UUID v4 and the header carries the request and who took it', () => {
    const holder = newHolder()
    expect(holder).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(newHolder()).not.toBe(holder)
    expect(liveHeader({ id: '2f9c3b1e-7a54-4c1d-9c3e-0d1f2a3b4c5d', holder })).toBe(`2f9c3b1e-7a54-4c1d-9c3e-0d1f2a3b4c5d;holder=${holder}`)
  })

  it('asks, takes, releases, declines and ends with the contract paths and bodies', async () => {
    const fake = new FakeEngine()
    const holder = newHolder()
    const api = live(fake.client(), fake.appId, holder)
    const asked = fake.live.ask(photo)
    const path = `/v1/apps/my_app/live-requests/${asked.id}`
    expect(await api.list({ screen: 'app.notes' })).toEqual({ requests: [asked], poll_ms: 4000 })
    expect([...fake.requests.at(-1)!.query]).toEqual([['holder', holder], ['screen', 'app.notes']])
    expect(await api.take(asked.id)).toMatchObject({ state: 'taken', taken_by_me: true })
    expect(fake.requests.at(-1)).toMatchObject({ method: 'POST', path: `${path}/take`, body: { holder } })
    expect((await api.list()).requests[0]).toMatchObject({ id: asked.id, taken_by_me: true })
    expect(await api.release(asked.id, { keepalive: true })).toMatchObject({ state: 'pending', taken_by_me: false })
    await api.take(asked.id)
    expect(await api.expire(asked.id, 'record_gone')).toMatchObject({ state: 'expired', reason: 'record_gone' })
    expect(fake.requests.at(-1)).toMatchObject({ path: `${path}/expire`, body: { holder, reason: 'record_gone' } })
    const other = fake.live.ask(photo)
    expect(await api.decline(other.id)).toMatchObject({ state: 'declined' })
    expect((await api.list()).requests).toEqual([])
  })

  it('gives the rejection rule: the first one wins, and what is finished or someone else\'s cannot be taken', async () => {
    const fake = new FakeEngine()
    const api = live(fake.client(), fake.appId, newHolder())
    const asked = fake.live.ask(photo)
    fake.live.takeElsewhere(asked.id)
    expect(liveRule(await caught(api.take(asked.id)))).toBe('live_request_taken')
    expect(liveRule(await caught(api.release(asked.id)))).toBe('live_request_not_yours')
    fake.live.end(asked.id, 'declined')
    expect(liveRule(await caught(api.take(asked.id)))).toBe('live_request_final')
    expect(liveRule(await caught(api.take('00000000-0000-4000-8000-999999999999')))).toBe('live_request_not_found')
    expect(liveRule(new EngineError(403, 'permission_denied', 'no', [{ rule: 'denied', message: 'no' }]))).toBeNull()
    expect(liveRule(new Error('x'))).toBeNull()
  })

  it('the save marks it done in the same request; if rejected, it writes nothing', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const holder = newHolder()
    const asked = fake.live.ask(photo)
    await client.takeLiveRequest(fake.appId, asked.id, holder)
    const missing = await caught(client.createRecord(fake.appId, 'app.tags', { name: 'x' }, { live: { id: asked.id, holder } }))
    expect([liveRule(missing), liveSaveRefused(missing)]).toEqual(['live_request_mismatch', true])
    expect(fake.tables.tags ?? []).toEqual([])
    const { record } = await client.createRecord(fake.appId, 'app.notes', { title: 'A' }, { live: { id: asked.id, holder } })
    expect(fake.requests.at(-1)!.headers.get('VillApps-Live-Request')).toBe(`${asked.id};holder=${holder}`)
    expect(fake.live.get(asked.id)).toMatchObject({ state: 'done', result_record: record.id })
    const edit = fake.live.ask({ ...photo, record: record.id })
    await client.updateRecord(fake.appId, 'app.notes', record.id, { title: 'B' }, record.updated_at, { live: { id: edit.id, holder } })
    expect(fake.live.get(edit.id)).toMatchObject({ state: 'done', result_record: record.id })
    expect(liveSaveRefused(new EngineError(422, 'validation_failed', 'no', [{ rule: 'live_field_invalid', message: 'no' }]))).toBe(false)
  })

  it('the wait is the engine\'s, doubles with each failure and never exceeds one minute', () => {
    expect([0, 1, 2, 3, 4, 9, 400].map((n) => livePollWait(4_000, n))).toEqual([4_000, 8_000, 16_000, 32_000, LIVE_POLL_MAX_MS, LIVE_POLL_MAX_MS, LIVE_POLL_MAX_MS])
    expect(livePollWait(0, 0)).toBe(1_000)
    expect([...PAGE_LIVE_KINDS]).not.toContain('reading')
    expect([...PAGE_LIVE_KINDS]).not.toContain('scan')
  })

  it('a notice about pending requests arrives like the others, with its event and its count', async () => {
    const fake = new FakeEngine()
    fake.addNotice({ event: 'pending', counts: { create: 0, edit: 0, delete: 0, reload: 0, pending: 1 }, body: 'Waiting for someone: Note 1' })
    expect((await fake.client().listNotices(fake.appId))[0]).toMatchObject({ kind: 'auto', event: 'pending', counts: { pending: 1 }, body: 'Waiting for someone: Note 1' })
  })
})
