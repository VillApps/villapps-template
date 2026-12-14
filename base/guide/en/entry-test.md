# Test an entry

How to test an entry and the page that makes its links without the engine; part of `entry.md`.

The example tests the entry `app.intake` and its screens (`entry-update.md`), whose links the page of
`entry-link-button.md` makes.

`FakeEngine.defineEntry(id, definition)` registers the entry as its file declares it (and throws if the engine would
refuse it); `submitEntry(link, values)` stands for someone sending the form. `entryHost` says whether the engine is a
server with an account, `expireEntryLink(link)` ends a link, and `entryFailure` makes the next links fail with the
error you say. The browser's page and the encryption are not there: they are VillApps', not the app's. Run
`npm test -- app/screens/intake_links`.

```ts file=app/screens/intake_links/entry.test.ts
import { describe, expect, it } from 'vitest'
import { entries, entryRule } from '@villapps/base'
import { atomEntry, FakeEngine } from '@villapps/base/testing'
import intake from '../../entries/intake.json'
import appointments from '../appointments/screen.json'
import intakes from '../intakes/screen.json'

function engine() {
  const fake = new FakeEngine()
  fake.atoms.push(
    atomEntry({ kind: 'screen', id: 'app.appointments', ref: 'screen:app.appointments', definition: appointments as never }),
    atomEntry({ kind: 'screen', id: 'app.intakes', ref: 'screen:app.intakes', definition: intakes as never }),
  )
  fake.defineEntry(intake.id, intake)
  const appointment = fake.insert('appointments', { patient: 'Ana', at: '2030-01-07T15:00:00Z' })
  const record = fake.insert('intakes', { appointment: appointment.id })
  return { fake, record: record.id, api: entries(fake.client(), fake.appId) }
}

describe('the form before the visit', () => {
  it('fills the record of its appointment, once', async () => {
    const { fake, record, api } = engine()
    const link = await api.createLink('app.intake', { record })
    expect(link).toMatchObject({ state: 'live', record, uses_max: 1 })
    expect(fake.submitEntry(link.id, { reason: 'Headache', first_visit: true })).toEqual({ id: record })
    expect(fake.tables.intakes).toMatchObject([{ id: record, reason: 'Headache', updated_by: 'entry:app.intake' }])
    expect(fake.submitEntry(link.id, { reason: 'Another' })).toEqual({ rejected: 'used' })
    expect(await api.links('app.intake', record)).toMatchObject([{ state: 'used', written: 1, rejected: 1, url: null }])
  })

  it('a field it does not declare is refused, and a revoked link writes nothing', async () => {
    const { fake, record, api } = engine()
    const link = await api.createLink('app.intake', { record })
    expect(fake.submitEntry(link.id, { appointment: 2 })).toEqual({ rejected: 'unknown_field' })
    const other = await api.createLink('app.intake', { record })
    await api.revoke(other.id)
    expect(fake.submitEntry(other.id, { reason: 'Headache' })).toEqual({ rejected: 'revoked' })
  })

  it('without a record, or on an engine that is not a server, there is no link', async () => {
    const { fake, record, api } = engine()
    expect(entryRule(await api.createLink('app.intake').catch((e: unknown) => e))).toBe('entry_record_required')
    fake.entryHost.server_mode = false
    expect(entryRule(await api.createLink('app.intake', { record }).catch((e: unknown) => e))).toBe('entries_need_server')
    expect(await api.available()).toEqual([])
  })
})
```
