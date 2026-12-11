import { describe, expect, it } from 'vitest'
import { atomEntry } from '../testing/fixtures'
import { FakeEngine } from '../testing/fake-engine'
import { entries, entryRule } from './entries'
import { EngineError } from './errors'
import { keepingRule } from './keeping'

const caught = async (p: Promise<unknown>): Promise<unknown> => p.then(() => { throw new Error('no falló') }, (x: unknown) => x)

const contact = { title: { en: 'Write to us', es: 'Escríbanos' }, description: 'From the site', mode: 'form', screen: 'app.notes', fields: ['title', 'due'], uses: 2, expires: '2d' }
const followUp = { title: 'Follow up', mode: 'form', screen: 'app.notes', writes: 'update', fields: ['due', 'pinned'] }
const notice = { title: 'Payments', mode: 'hook', screen: 'app.notes', values: { title: '/data/id' } }

function engine() {
  const fake = new FakeEngine()
  fake.defineEntry('app.contact', contact)
  fake.defineEntry('app.follow_up', followUp)
  fake.defineEntry('app.payments', notice)
  return { fake, api: entries(fake.client(), fake.appId) }
}

describe('entries from the internet · SDK', () => {
  it('available returns the forms the caller can use, with their limits; never another system\'s notices', async () => {
    const { fake, api } = engine()
    expect(await api.available()).toEqual([
      { id: 'app.contact', title: 'Write to us', description: 'From the site', screen: 'app.notes', writes: 'create', fields: ['title', 'due'], expires_hours: 48, uses: 2 },
      { id: 'app.follow_up', title: 'Follow up', description: null, screen: 'app.notes', writes: 'update', fields: ['due', 'pinned'], expires_hours: 168, uses: 1 },
    ])
    const req = fake.requests.at(-1)!
    expect([req.method, req.path]).toEqual(['GET', '/v1/apps/my_app/entries/available'])
  })

  it('available hides what was not granted, what the caller cannot write and everything if the engine cannot open links', async () => {
    const { fake, api } = engine()
    const ids = async () => (await api.available()).map((e) => e.id)
    fake.deny('entry:app.contact')
    expect(await ids()).toEqual(['app.follow_up'])
    fake.allow('entry:app.contact')
    fake.deny('action:app.notes.edit')
    expect(await ids()).toEqual(['app.contact'])
    fake.allow('action:app.notes.edit')
    fake.deny('field:app.notes.due')
    expect(await ids()).toEqual([])
    fake.allow('field:app.notes.due')
    fake.entryHost.account = false
    expect(await ids()).toEqual([])
  })

  it('createLink sends the record and the limits to the entry\'s route and returns the link with its address', async () => {
    const { fake, api } = engine()
    const note = fake.insert('notes', { title: 'One' })
    const link = await api.createLink('app.follow_up', { record: note.id, expires_in: '24h', uses: 1 })
    expect(link).toMatchObject({ entry: 'app.follow_up', mode: 'form', record: note.id, state: 'live', uses_max: 1, limit_per_hour: 20, written: 0, rejected: 0, created_by: 'owner', created_by_name: null })
    expect(link.id).toMatch(/^[a-z2-7]{26}$/)
    expect(link.url).toBe(`https://entries.example/e/${link.id}#fake-public-key-1`)
    expect(Date.parse(link.expires_at) - Date.parse(link.created_at)).toBe(24 * 3_600_000)
    const req = fake.requests.at(-1)!
    expect([req.method, req.path]).toEqual(['POST', '/v1/apps/my_app/entries/app.follow_up/links'])
    expect(req.body).toEqual({ record: note.id, expires_in: '24h', uses: 1 })
    // Without options, the entry's own are used.
    expect(await api.createLink('app.contact')).toMatchObject({ record: null, uses_max: 2 })
    expect(fake.requests.at(-1)!.body).toEqual({})
  })

  it('each rejection is the engine error with its rule', async () => {
    const { fake, api } = engine()
    const note = fake.insert('notes', { title: 'One' })
    const refused = async (p: Promise<unknown>) => {
      const e = await caught(p)
      expect(e).toBeInstanceOf(EngineError)
      return [(e as EngineError).status, entryRule(e)]
    }
    expect(await refused(api.createLink('app.none'))).toEqual([404, 'entry_unknown'])
    expect(await refused(api.createLink('app.payments'))).toEqual([403, 'owner_only'])
    expect(await refused(api.createLink('app.follow_up'))).toEqual([422, 'entry_record_required'])
    expect(await refused(api.createLink('app.contact', { record: note.id }))).toEqual([422, 'entry_record_not_allowed'])
    expect((await refused(api.createLink('app.follow_up', { record: 999 })))[0]).toBe(404)
    expect(await refused(api.createLink('app.contact', { uses: 3 }))).toEqual([422, 'max'])
    expect(await refused(api.createLink('app.contact', { expires_in: '3d' }))).toEqual([422, 'max'])
    expect(await refused(api.createLink('app.contact', { expires_in: 'soon' }))).toEqual([422, 'pattern'])
    fake.deny('field:app.notes.due')
    expect(await refused(api.createLink('app.contact'))).toEqual([403, 'denied'])
    fake.allow('field:app.notes.due')
    fake.deny('entry:app.contact')
    expect(await refused(api.createLink('app.contact'))).toEqual([403, 'denied'])
    fake.allow('entry:app.contact')
    fake.entryFailure = { status: 409, code: 'conflict', rule: 'entry_links_full', message: 'Full.' }
    expect(await refused(api.createLink('app.contact'))).toEqual([409, 'entry_links_full'])
    fake.entryFailure = null
    fake.entryHost.account = false
    expect(await refused(api.createLink('app.contact'))).toEqual([409, 'account_required'])
    fake.entryHost.server_mode = false
    expect(await refused(api.createLink('app.contact'))).toEqual([409, 'entries_need_server'])
    expect(entryRule(new Error('otra cosa'))).toBeNull()
    expect(fake.entryLinks).toEqual([])
  })

  it('links returns them from newest to oldest, or only those of one record; each person sees and revokes only their own', async () => {
    const { fake, api } = engine()
    const [a, b] = [fake.insert('notes', { title: 'A' }), fake.insert('notes', { title: 'B' })]
    const first = await api.createLink('app.follow_up', { record: a.id })
    expect(first.revoked_reason).toBeNull()
    const second = await api.createLink('app.follow_up', { record: b.id })
    expect((await api.links('app.follow_up')).map((l) => l.id)).toEqual([second.id, first.id])
    expect((await api.links('app.follow_up', a.id)).map((l) => l.id)).toEqual([first.id])
    const req = fake.requests.at(-1)!
    expect([req.method, req.path, req.query.get('record')]).toEqual(['GET', '/v1/apps/my_app/entries/app.follow_up/links', String(a.id)])
    fake.me = { ...fake.me, group: 'front_desk', person: { account: '42', name: 'Ana' } }
    const own = await api.createLink('app.follow_up', { record: a.id })
    expect(own).toMatchObject({ created_by: 'person:42', created_by_name: 'Ana' })
    expect((await api.links('app.follow_up')).map((l) => l.id)).toEqual([own.id])
    // Whoever administers the app and the owner do not see, on the page, those of others either: the engine screen shows them.
    const ana = fake.me
    fake.me = { ...ana, group: 'admins', person: { account: '43', name: 'Beto' } }
    expect(await api.links('app.follow_up')).toEqual([])
    fake.me = { ...ana, group: 'owner', person: null }
    expect((await api.links('app.follow_up')).map((l) => l.id)).toEqual([second.id, first.id])
    expect(entryRule(await caught(api.revoke(own.id)))).toBe('entry_link_unknown')
    fake.me = ana
    expect(entryRule(await caught(api.revoke(first.id)))).toBe('entry_link_unknown')
    expect(await api.revoke(own.id)).toMatchObject({ state: 'revoked', url: null })
    expect([fake.requests.at(-1)!.method, fake.requests.at(-1)!.path]).toEqual(['DELETE', `/v1/apps/my_app/entry-links/${own.id}`])
  })

  it('the page does not reach what belongs to the owner on the engine screens: all the entries and a notice\'s secret', async () => {
    const { fake } = engine()
    const call = (method: string, path: string) =>
      fake.fetch(`${fake.door}/v1/apps/my_app/${path}`, { method, headers: { Authorization: `Bearer ${fake.token}` } })
    expect((await call('GET', 'entries')).status).toBe(403)
    expect((await call('PUT', 'entries/app.payments/secret')).status).toBe(403)
    expect((await call('DELETE', 'entries/app.payments/secret')).status).toBe(403)
  })
})

describe('entries from the internet · the fake engine', () => {
  it('a submission creates the record with the entry as author, is left in the log with the entry route and notifies the table', async () => {
    const { fake, api } = engine()
    const link = await api.createLink('app.contact')
    expect(fake.submitEntry(link.id, { title: 'Hello', due: null })).toEqual({ id: 1 })
    expect(fake.tables.notes).toMatchObject([{ id: 1, title: 'Hello', status: 'open', created_by: 'entry:app.contact' }])
    expect(fake.auditLog.at(-1)).toMatchObject({ actor: { group: 'entry', via: 'entry', entry: 'app.contact' }, action: 'create', screen: 'app.notes', record: 1, before: null })
    expect(await api.links('app.contact')).toMatchObject([{ written: 1, state: 'live' }])
  })

  it('a frozen record takes no links, and what arrives through an earlier one is rejected', async () => {
    const { fake, api } = engine()
    const notes = fake.entry('app.notes')
    notes.definition = { ...(notes.definition as object), keeping: { freeze: { field: 'status', values: ['done'] } } } as never
    const open = fake.insert('notes', { title: 'A', status: 'open' })
    const frozen = fake.insert('notes', { title: 'B', status: 'done' })
    const refused = await caught(api.createLink('app.follow_up', { record: frozen.id }))
    expect([(refused as EngineError).status, entryRule(refused), keepingRule(refused)]).toEqual([409, 'record_frozen', 'record_frozen'])
    expect(fake.entryLinks).toEqual([])
    const before = await api.createLink('app.follow_up', { record: open.id })
    open.status = 'done'
    expect(fake.submitEntry(before.id, { due: '2030-01-01' })).toEqual({ rejected: 'record_frozen' })
    expect(open.due).toBeUndefined()
  })

  it('rejects with its reason what is undeclared, invalid, the record that is no longer there and a used, expired or revoked link', async () => {
    const { fake, api } = engine()
    const note = fake.insert('notes', { title: 'A' })
    const bad = await api.createLink('app.contact')
    expect(fake.submitEntry(bad.id, { pinned: true })).toEqual({ rejected: 'unknown_field' })
    expect(await api.links('app.contact')).toMatchObject([{ state: 'live', written: 0, rejected: 1, last_rejection: 'unknown_field' }])
    expect(fake.submitEntry(bad.id, { title: 'x', due: 'tomorrow' })).toEqual({ rejected: 'invalid_value' })
    expect(fake.tables.notes).toMatchObject([{ title: 'A' }])
    // Each submission spends a use, whether it is written or not.
    expect(await api.links('app.contact')).toMatchObject([{ state: 'used', written: 0, rejected: 2, last_rejection: 'invalid_value' }])
    const link = await api.createLink('app.follow_up', { record: note.id })
    const gone = await api.createLink('app.follow_up', { record: note.id })
    expect(fake.submitEntry(link.id, { due: '2030-01-01' })).toEqual({ id: note.id })
    expect(fake.submitEntry(link.id, { due: '2030-01-02' })).toEqual({ rejected: 'used' })
    fake.tables.notes = []
    expect(fake.submitEntry(gone.id, { due: '2030-01-01' })).toEqual({ rejected: 'record_missing' })
    const late = await api.createLink('app.contact')
    fake.expireEntryLink(late.id)
    expect(fake.submitEntry(late.id, { title: 'x' })).toEqual({ rejected: 'expired' })
    // An expired one can be revoked; a used one does not change.
    expect(await api.revoke(late.id)).toMatchObject({ state: 'revoked' })
    expect(await api.revoke(link.id)).toMatchObject({ state: 'used', revoked_at: null })
    const shut = await api.createLink('app.contact')
    await api.revoke(shut.id)
    expect(fake.submitEntry(shut.id, { title: 'x' })).toEqual({ rejected: 'revoked' })
  })

  it('defineEntry throws what the engine would reject from the file', () => {
    const fake = new FakeEngine()
    const define = (extra: Record<string, unknown>) => () => fake.defineEntry('app.bad', { ...contact, ...extra })
    expect(define({ mode: 'mail' })).toThrow(/form or hook/)
    expect(define({ screen: 'app.none' })).toThrow(/unknown_reference/)
    expect(define({ fields: ['title', 'nope'] })).toThrow(/unknown_reference/)
    expect(define({ fields: ['title', 'parent'] })).toThrow(/entry_field_not_allowed/)
    expect(define({ fields: ['title', 'tags'] })).toThrow(/entry_field_not_allowed/)
    expect(define({ fields: ['due'] })).toThrow(/entry_missing_required/)
    expect(define({ ...notice, writes: 'update' })).toThrow(/cannot have writes/)
    expect(define({ ...notice, uses: 3 })).toThrow(/cannot have uses/)
    expect(fake.atoms.some((a) => a.kind === 'entry')).toBe(false)
  })

  it('an entry can be named like a screen: denying one does not deny the other', async () => {
    const { fake, api } = engine()
    fake.atoms = [atomEntry({ kind: 'screen', id: 'app.contact', ref: 'screen:app.contact', definition: { kind: 'screen', id: 'app.contact', title: 'Contact', view: 'custom' } as never }), ...fake.atoms]
    fake.deny('entry:app.contact')
    expect(fake.atoms.find((a) => a.id === 'app.contact' && a.kind === 'screen')!.granted).toBe(true)
    expect((await api.available()).map((e) => e.id)).toEqual(['app.follow_up'])
  })
})
