import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { EngineClient, EngineError, grantsOf, isPermissionDenied, pendingOf, permissionDenials } from './index'

describe('sdk · permissions the page can read', () => {
  it('reads what the atoms grant: screens, fields and denied actions', async () => {
    const fake = new FakeEngine()
    fake.deny('field:app.notes.cost')
    fake.deny('action:app.notes.delete')
    fake.deny('screen:app.tags')
    const grants = await fake.client().readGrants('my_app')
    expect(grants.isGranted('app.notes')).toBe(true)
    expect(grants.isGranted('app.tags')).toBe(false)
    expect(grants.isGranted('app.secret')).toBe(false)
    expect(grants.isGranted('app.no_existe')).toBe(false)
    expect(grants.deniedFields('app.notes')).toEqual(['cost'])
    expect(grants.isFieldDenied('app.notes', 'cost')).toBe(true)
    expect(grants.isFieldDenied('app.notes', 'title')).toBe(false)
    expect(grants.isActionDenied('app.notes', 'delete')).toBe(true)
    expect(grants.isActionDenied('app.notes', 'edit')).toBe(false)
    expect(grants.isActionDenied('app.tags', 'view')).toBe(true)
    expect(grantsOf([]).deniedFields('app.notes')).toEqual([])
  })

  it('reads the changes awaiting confirmation and leaves out those no longer waiting', async () => {
    const fake = new FakeEngine()
    expect(await fake.client().listPendingChanges('my_app')).toEqual([])
    const change = fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    const list = await fake.client().listPendingChanges('my_app')
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: change.id, atom: 'field:app.notes.cost', change: 'remove_field', values_lost: 40, status: 'pending' })
    expect(pendingOf({ pending_changes: [{ ...change, status: 'confirmed' }, { ...change, id: 9 }] })).toHaveLength(1)
    expect(pendingOf(null)).toEqual([])
  })

  it('asks to open each engine screen with the arguments that belong to it and nothing else', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    expect(await client.openPanel('my_app', 'grants')).toBe(true)
    expect(await client.openPanel('my_app', 'grants', { focus: 'field:app.notes.cost' })).toBe(true)
    expect(await client.openPanel('my_app', 'pending-changes', { focus: 3 })).toBe(true)
    expect(await client.openPanel('my_app', 'record', { screen: 'app.notes', record: 7 })).toBe(true)
    expect(fake.panels).toEqual([
      { panel: 'grants', args: {} },
      { panel: 'grants', args: { focus: 'field:app.notes.cost' } },
      { panel: 'pending-changes', args: { focus: 3 } },
      { panel: 'record', args: { screen: 'app.notes', record: 7 } },
    ])
  })

  it('loads and sources open without arguments', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    expect(await client.openPanel('my_app', 'loads')).toBe(true)
    expect(await client.openPanel('my_app', 'sources')).toBe(true)
    expect(fake.panels).toEqual([{ panel: 'loads', args: {} }, { panel: 'sources', args: {} }])
    // @ts-expect-error it takes no argument
    await expect(client.openPanel('my_app', 'loads', { focus: 'x' })).rejects.toMatchObject({ status: 400 })
  })

  it('an argument that does not belong to the screen is rejected by the engine with its rule', async () => {
    const fake = new FakeEngine()
    const client = fake.client() as unknown as { openPanel: (app: string, panel: string, args?: unknown) => Promise<boolean> }
    const error = (await client.openPanel('my_app', 'grants', { record: 1 }).catch((e) => e)) as EngineError
    expect(error).toMatchObject({ status: 400, code: 'bad_request' })
    expect(error.details[0]!.rule).toBe('panel_arguments')
    await expect(client.openPanel('my_app', 'record', {})).rejects.toMatchObject({ status: 400 })
    expect(fake.panels).toEqual([])
  })

  it('the page client cannot grant, confirm, reject or read the full record', async () => {
    const methods = Object.getOwnPropertyNames(EngineClient.prototype)
    for (const forbidden of [/grant(?!s?$)/i, /replace/i, /confirm/i, /reject/i, /full/i, /pending(?!Changes)/i]) {
      expect(methods.filter((m) => forbidden.test(m) && m !== 'readGrants'), String(forbidden)).toEqual([])
    }
    // And the page door does not serve those routes even if they are called by hand.
    const fake = new FakeEngine()
    for (const path of ['grants', 'pending/1/confirm', 'pending/1/reject', 'full/screens/app.notes/records']) {
      const response = await fake.fetch(`${fake.door}/v1/apps/my_app/${path}`, { method: path === 'grants' ? 'GET' : 'POST', headers: { Authorization: `Bearer ${fake.token}` } })
      expect(response.status, path).toBe(403)
    }
  })

  it('a 403 permission_denied names the atom that was denied', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open', cost: '1.00' })
    fake.deny('action:app.notes.delete')
    fake.deny('field:app.notes.cost')
    const client = fake.client()
    const refusedDelete = await client.deleteRecord('my_app', 'app.notes', 1).catch((e) => e)
    expect(isPermissionDenied(refusedDelete)).toBe(true)
    expect(permissionDenials(refusedDelete).map((d) => d.atom)).toEqual(['action:app.notes.delete'])
    const refusedField = await client.updateRecord('my_app', 'app.notes', 1, { cost: '2.00' }).catch((e) => e)
    expect(permissionDenials(refusedField)[0]).toMatchObject({ atom: 'field:app.notes.cost', field: 'cost', rule: 'denied' })
    expect(permissionDenials(new Error('x'))).toEqual([])
    // What is denied is not delivered by another route: neither the record nor the list.
    const record = await client.getRecord('my_app', 'app.notes', 1)
    expect(record.denied_fields).toEqual(['cost'])
    expect('cost' in record.record).toBe(false)
    const page = await client.listRecords('my_app', 'app.notes')
    expect(page.columns).not.toContain('cost')
    expect(page.denied_fields).toEqual(['cost'])
    expect(page.totals).toEqual({})
    expect(JSON.stringify(page)).not.toContain('1.00')
  })
})
