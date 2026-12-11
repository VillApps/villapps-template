import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { EngineError, hasRule, pendingUndo, watchWindowCommands, type WindowStatus, type WindowView } from './index'

const until = async (condition: () => boolean, ms = 2000) => {
  const start = Date.now()
  while (!condition()) {
    if (Date.now() - start > ms) throw new Error('timeout esperando la condición')
    await new Promise((r) => setTimeout(r, 5))
  }
}
const caught = async (p: Promise<unknown>): Promise<unknown> => p.then(() => { throw new Error('no falló') }, (x: unknown) => x)

const VIEW: WindowView = { focused: true, minimized: false, place: { kind: 'other' }, list: null, form: null, notices: [], cut: false }

/** A place where focus is listened to, without a real window. */
function scope() {
  const listeners = new Set<() => void>()
  return {
    addEventListener: (_: string, l: unknown) => void listeners.add(l as () => void),
    removeEventListener: (_: string, l: unknown) => void listeners.delete(l as () => void),
    focus: () => [...listeners].forEach((l) => l()),
    get size() {
      return listeners.size
    },
  }
}

function watch(fake: FakeEngine, over: Partial<Parameters<typeof watchWindowCommands>[2]> = {}, focus = scope()) {
  const statuses: WindowStatus[] = []
  const errors: unknown[] = []
  let proposals = 0
  const client = fake.client()
  const stop = watchWindowCommands(
    client,
    fake.appId,
    { onShow: async () => 'arrived', onSee: () => VIEW, onProposals: () => (proposals += 1), onStatus: (s) => statuses.push(s), onError: (e) => errors.push(e), ...over },
    { retryMs: { min: 5, max: 20 }, scope: focus as never, heartbeatSeconds: 15 },
  )
  return { stop, statuses, errors, client, focus, proposals: () => proposals }
}

describe('the AI with the person · commands for the window', () => {
  it('answers each command with the window the engine gave it, and notifies about proposals', async () => {
    const fake = new FakeEngine()
    const targets: unknown[] = []
    const w = watch(fake, { onShow: async (target) => (targets.push(target), 'form_open') })
    await until(() => w.statuses.includes('live'))
    expect(await fake.ai.show({ screen: 'app.notes', record: 4, read_only: true })).toEqual({ window: fake.ai.windows[0], result: 'form_open' })
    expect(targets).toEqual([{ screen: 'app.notes', record: 4, read_only: true }])
    expect(await fake.ai.see()).toEqual({ window: fake.ai.windows[0], result: 'seen', view: VIEW })
    // When the stream is opened and with each change.
    expect(w.proposals()).toBe(1)
    fake.ai.propose({ screen: 'app.notes', values: { title: 'x' } })
    await until(() => w.proposals() === 2)
    w.stop()
  })

  it('if something fails when going or looking it answers window_failed and reports it', async () => {
    const fake = new FakeEngine()
    const w = watch(fake, { onShow: () => Promise.reject(new Error('roto')), onSee: () => { throw new Error('roto2') } })
    await until(() => w.statuses.includes('live'))
    expect((await fake.ai.show({ view: 'home' })).result).toBe('window_failed')
    expect((await fake.ai.see()).result).toBe('window_failed')
    expect(w.errors).toHaveLength(2)
    w.stop()
  })

  it('an answer that the engine no longer expects (404) is not an error', async () => {
    const fake = new FakeEngine()
    let arrive: (r: 'arrived') => void = () => {}
    const w = watch(fake, { onShow: () => new Promise((r) => (arrive = r)) })
    await until(() => w.statuses.includes('live'))
    void fake.ai.show({ screen: 'app.notes' })
    await new Promise((r) => setTimeout(r, 20))
    fake.ai.forget()
    arrive('arrived')
    await until(() => fake.ai.answers.length === 1)
    expect(w.errors).toEqual([])
    w.stop()
  })

  it('reconnects if the connection is cut, and with the renewed session', async () => {
    const fake = new FakeEngine()
    const w = watch(fake)
    await until(() => w.statuses.includes('live'))
    fake.ai.cut()
    await until(() => fake.ai.windows.length === 2 && fake.ai.connected)
    expect(w.statuses).toContain('down')
    const session = fake.renewSession()
    w.client.setSession(session)
    await until(() => fake.ai.windows.length >= 3 && fake.ai.connected)
    expect((await fake.ai.see()).result).toBe('seen')
    w.stop()
  })

  it('if another page takes the stream it does not take it back: it waits for the person to return', async () => {
    const fake = new FakeEngine()
    const first = watch(fake)
    await until(() => first.statuses.includes('live'))
    const second = watch(fake)
    await until(() => first.statuses.includes('replaced'))
    await new Promise((r) => setTimeout(r, 60))
    expect(fake.ai.windows).toHaveLength(2)
    // The person returns to the first one: it is the window again.
    first.focus.focus()
    await until(() => fake.ai.windows.length === 3)
    await until(() => second.statuses.includes('replaced'))
    first.stop()
    second.stop()
    expect(first.focus.size).toBe(0)
  })

  it('it does not exist through the network door: it stops and does not insist', async () => {
    const fake = new FakeEngine()
    fake.ai.ownerOnly = true
    const w = watch(fake)
    await until(() => w.statuses.includes('stopped'))
    await new Promise((r) => setTimeout(r, 40))
    expect(fake.requests.filter((r) => r.path.endsWith('/window/commands'))).toHaveLength(1)
    expect(hasRule(w.errors[0], 'owner_only')).toBe(true)
    w.stop()
  })
})

describe('proposals, undo and production · SDK', () => {
  it('lists, reads, saves with its header and discards; one that is no longer there says so with its rule', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const p = fake.ai.propose({ screen: 'app.notes', values: { title: 'Buy milk' } })
    expect(await client.listProposals('my_app')).toEqual([{ id: p.id, screen: 'app.notes', record: null, client: p.client, created_at: p.created_at }])
    expect((await client.getProposal('my_app', p.id)).values).toEqual({ title: 'Buy milk' })
    const saved = await client.createRecord('my_app', 'app.notes', { title: 'Buy milk' }, { proposal: p.id })
    expect(fake.requests.at(-1)!.headers.get('VillApps-Proposal')).toBe(p.id)
    const gone = await caught(client.updateRecord('my_app', 'app.notes', saved.record.id, { title: 'x' }, undefined, { proposal: p.id }))
    expect(hasRule(gone, 'proposal_gone')).toBe(true)
    expect((gone as EngineError).status).toBe(409)
    // Without options, there is no header.
    await client.createRecord('my_app', 'app.notes', { title: 'mine' })
    expect(fake.requests.at(-1)!.headers.get('VillApps-Proposal')).toBeNull()
    const q = fake.ai.propose({ screen: 'app.notes', values: {} })
    expect(await client.discardProposal('my_app', q.id)).toBe(q.id)
    expect(hasRule(await caught(client.getProposal('my_app', q.id)), 'proposal_unknown')).toBe(true)
  })

  it('calls are requested with their filters, and pending requests are grouped by call', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    expect(await client.listAiCalls('my_app', { screen: 'app.notes', record: 3, limit: 5, cursor: '2' })).toEqual({ calls: [], next_cursor: null })
    expect(Object.fromEntries(fake.requests.at(-1)!.query)).toEqual({ screen: 'app.notes', record: '3', limit: '5', cursor: '2' })
    const request = (id: number, call: string, state: 'pending' | 'rejected') => ({ id, call, state, note: null, requested_by: 'ai:my-ai', requested_at: '2026-11-22T10:00:00Z', decided_at: null, decided_by: null })
    fake.ai.undoRequests = [request(1, 'a', 'pending'), request(2, 'b', 'rejected')] as never
    expect([...pendingUndo(await client.listUndoRequests('my_app')).keys()]).toEqual(['a'])
    expect((await client.getProduction('my_app')).mode).toBe('works')
  })

  it('the page SDK has nothing to undo with or to change mode with: that belongs to the person', () => {
    const client = new FakeEngine().client() as unknown as Record<string, unknown>
    for (const name of ['undoAiCall', 'planUndo', 'confirmUndo', 'rejectUndo', 'closeWorks', 'backToWorks', 'requestWorks']) expect([name, client[name]]).toEqual([name, undefined])
  })
})
