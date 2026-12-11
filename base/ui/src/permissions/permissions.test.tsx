import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { EngineProvider } from '../engine/EngineContext'
import { useQuery } from '../engine/useQuery'
import { EngineErrorNotice } from './EngineErrorNotice'
import { useGrants, useOpenPanel, usePendingChanges } from './hooks'

function seed(fake: FakeEngine) {
  fake.insert('notes', { title: 'Buy milk', status: 'open', priority: 2, cost: '10.50', pinned: false })
  fake.insert('notes', { title: 'Write report', status: 'done', priority: 5, cost: '4.25', pinned: true })
}

/** What the page must never request: they are routes of the engine's screens. */
const ownerRoutes = /^\/v1\/apps\/[^/]+\/(grants|full\/|pending\/)/
const neverOwner = (fake: FakeEngine) => expect(fake.requests.filter((r) => ownerRoutes.test(r.path))).toEqual([])

describe('permissions · what was not granted is not offered', () => {
  it('without the delete action, the form does not offer delete; without create, there is no "Nuevo"', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('action:app.notes.delete')
    fake.deny('action:app.notes.create')
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('2 records')
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    expect(within(form).getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: 'Delete' })).toBeNull()
    neverOwner(fake)
  })

  it('without the edit action, the record is seen without saving', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('action:app.notes.edit')
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    expect(within(form).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(await within(form).findByLabelText(/Title/)).toBeDisabled()
  })

  it('the offer is withdrawn on its own when the person changes the permission (the engine announces it)', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
    act(() => fake.deny('action:app.notes.create'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'New' })).toBeNull())
    act(() => fake.allow('action:app.notes.create'))
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
  })

  it('an outdated page that insists gets the 403 and it says which atom was denied, with its name and its reference', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    await user.click(await within(form).findByRole('button', { name: 'Delete' }))
    // The engine did not announce the change: the page still offers what was already denied.
    fake.deny('action:app.notes.delete', { notify: false })
    await user.click(within(form).getByRole('button', { name: 'Yes, delete' }))
    const alert = await within(form).findByRole('alert')
    expect(alert).toHaveTextContent('You are not allowed to delete in Notes.')
    expect(alert).toHaveTextContent('Delete in “Notes”')
    expect(within(alert).getByText('action:app.notes.delete')).toBeInTheDocument()
    expect(alert).toHaveTextContent('The person denied this action to the AI.')
    expect(fake.tables.notes).toHaveLength(2)
    neverOwner(fake)
  })
})

describe('permissions · a withheld field is said to be withheld, never empty', () => {
  it('the record names the field by its title and opens the engine\'s full record through openPanel', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('field:app.notes.cost')
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    const withheld = await waitFor(() => {
      const el = form.querySelector('[data-field="cost"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(withheld).toHaveAttribute('data-withheld', 'true')
    expect(withheld).toHaveTextContent('Cost')
    expect(withheld).toHaveTextContent('Withheld')
    // There is no empty control in its place, and its value is nowhere on the screen.
    expect(within(form).queryByLabelText('Cost')).toBeNull()
    expect(document.body.textContent).not.toContain('10.50')
    // The rest of the form stays the same.
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Buy milk')
    await user.click(within(withheld).getByRole('button', { name: 'View or edit in the full record' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'record', args: { screen: 'app.notes', record: 1 } }]))
    // Saving another field does not send the withheld one.
    await user.clear(within(form).getByLabelText(/Title/))
    await user.type(within(form).getByLabelText(/Title/), 'Buy oat milk')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await screen.findByText('Record #1 saved.')
    expect(fake.requests.filter((r) => r.method === 'PATCH').at(-1)!.body).toMatchObject({ values: { title: 'Buy oat milk' } })
    expect(fake.tables.notes![0]!.cost).toBe('10.50')
    neverOwner(fake)
  })

  it('in Spanish it names the field with its Spanish title', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('field:app.notes.cost')
    const user = userEvent.setup()
    renderApp(fake, { language: 'es' })
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notas · #1/ })
    const withheld = await waitFor(() => {
      const el = form.querySelector('[data-field="cost"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(withheld).toHaveTextContent('Costo')
    expect(withheld).toHaveTextContent('Reservado')
    expect(within(withheld).getByRole('button', { name: 'Ver o editar en el registro completo' })).toBeInTheDocument()
  })

  it('when creating, the withheld field is said to be withheld and is neither requested nor sent', async () => {
    const fake = new FakeEngine()
    fake.deny('field:app.notes.cost')
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('0 records')
    await user.click(screen.getByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Notes/ })
    const withheld = form.querySelector('[data-field="cost"]') as HTMLElement
    expect(withheld).toHaveTextContent('Cost')
    expect(within(withheld).queryByRole('button')).toBeNull()
    await user.type(within(form).getByLabelText(/Title/), 'Pay rent')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await screen.findByText('Record #1 saved.')
    expect(fake.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/records')).at(-1)!.body).not.toHaveProperty('values.cost')
  })

  it('when the person grants the field again, the open record and the list bring it without reloading', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('field:app.notes.cost')
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    await waitFor(() => expect(form.querySelector('[data-field="cost"]')).toHaveAttribute('data-withheld', 'true'))
    act(() => fake.allow('field:app.notes.cost'))
    await waitFor(() => {
      const again = screen.getByRole('form', { name: /Notes · #1/ })
      expect(again.querySelector('[data-withheld]')).toBeNull()
      expect(within(again).getByLabelText(/Cost/)).toHaveDisplayValue(/^10\.50?$/)
    })
    await waitFor(() => expect(within(screen.getByRole('table')).getByRole('columnheader', { name: /Cost/ })).toBeInTheDocument())
    expect(document.querySelector('.withheld-columns')).toBeNull()
    // And on denying it again, it goes away on both sides.
    act(() => fake.deny('field:app.notes.cost'))
    await waitFor(() => expect(screen.getByRole('form', { name: /Notes · #1/ }).querySelector('[data-field="cost"]')).toHaveAttribute('data-withheld', 'true'))
    await waitFor(() => expect(within(screen.getByRole('table')).queryByRole('columnheader', { name: /Cost/ })).toBeNull())
    neverOwner(fake)
  })

  it('the list names the column and the total that the engine does not send, by their title', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('field:app.notes.cost')
    renderApp(fake)
    await screen.findByText('2 records')
    const table = screen.getByRole('table')
    expect(within(table).queryByRole('columnheader', { name: /Cost/ })).toBeNull()
    const note = await screen.findByRole('note')
    expect(note).toHaveTextContent('Withheld, not shown in the list: Cost')
    expect(screen.queryByLabelText('Totals')).toBeNull()
    expect(document.body.textContent).not.toContain('10.50')
  })

  it('a fixed filter on a denied field gives the 403 with the field, without taking down the rest of the app', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const definition = { ...fake.screen('app.notes'), list: { ...fake.screen('app.notes').list!, filter: [{ field: 'cost', op: 'not_empty' }] } }
    fake.setDefinition('app.notes', definition)
    fake.deny('field:app.notes.cost')
    const user = userEvent.setup()
    renderApp(fake)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The list uses the denied field cost.')
    expect(within(alert).getByText('field:app.notes.cost')).toBeInTheDocument()
    expect(alert).toHaveTextContent('The field “Cost” of “Notes”')
    expect(alert).toHaveTextContent('fixed_filter_denied_field')
    // The other screens carry on.
    await user.click(screen.getByRole('link', { name: /Tags/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tags' })).toBeInTheDocument()
  })

  it('a field removed from the page and written some other way is still a 403: the engine, not the page, decides', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.deny('field:app.notes.cost')
    const error = await fake.client().updateRecord('my_app', 'app.notes', 1, { cost: '1.00' }).catch((e) => e)
    expect(error).toMatchObject({ status: 403, code: 'permission_denied' })
    expect(fake.tables.notes![0]!.cost).toBe('10.50')
  })
})

describe('permissions · a custom view', () => {
  function Mine() {
    const { error, records, loading } = useQuery('app.cost_sum')
    const grants = useGrants()
    if (loading) return <p>loading</p>
    return (
      <div>
        <p>{`rows:${records.length}`}</p>
        <p>{`cost denied:${String(grants.isFieldDenied('app.notes', 'cost'))}`}</p>
        {error ? <EngineErrorNotice error={error} /> : null}
      </div>
    )
  }

  it('a query that reads a denied field fails in its place, with the atom; the rest carries on', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineQuery({ id: 'app.cost_sum', tablesRead: ['notes'], columns: [{ name: 'total', type: 'decimal' }], reads: ['field:app.notes.cost'], run: () => [['14.75']] })
    fake.deny('field:app.notes.cost')
    render(
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <Mine />
        <Other />
      </EngineProvider>,
    )
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Denied fields in notes: cost.')
    expect(within(alert).getByText('field:app.notes.cost')).toBeInTheDocument()
    expect(alert).toHaveTextContent('denied_columns')
    expect(screen.getByText('cost denied:true')).toBeInTheDocument()
    expect(await screen.findByText('tags:0')).toBeInTheDocument()
    // When the person grants it, the query is read again without reloading.
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => fake.allow('field:app.notes.cost'))
    expect(await screen.findByText('rows:1')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  function Other() {
    const { records } = useQuery('app.tag_names')
    return <p>{`tags:${records.length}`}</p>
  }

  it('useOpenPanel and usePendingChanges are the only thing the view has for the engine\'s screens', async () => {
    const fake = new FakeEngine()
    fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 3 })
    function Probe() {
      const open = useOpenPanel()
      const pending = usePendingChanges()
      return <button onClick={() => void open('pending-changes', { focus: pending[0]!.id })}>{`open ${pending.length}`}</button>
    }
    const user = userEvent.setup()
    render(
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <Probe />
      </EngineProvider>,
    )
    await user.click(await screen.findByRole('button', { name: 'open 1' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'pending-changes', args: { focus: 1 } }]))
  })
})

describe('permissions · the shell\'s "Permisos" entry', () => {
  it('it is next to Actividad and asks to open the engine\'s permissions screen', async () => {
    const fake = new FakeEngine()
    const user = userEvent.setup()
    renderApp(fake)
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    expect(within(nav).getByRole('link', { name: /Activity/ })).toBeInTheDocument()
    await user.click(within(nav).getByRole('button', { name: /Permissions/ }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'grants', args: {} }]))
    neverOwner(fake)
  })

  it('in Spanish it says "Permisos"; if the engine does not open it, it says so next to the button', async () => {
    const fake = new FakeEngine()
    fake.panelFailure = { status: 409, code: 'conflict', message: 'The engine has no window to open it.' }
    const user = userEvent.setup()
    renderApp(fake, { language: 'es' })
    const nav = await screen.findByRole('navigation', { name: 'Menú de la app' })
    await user.click(within(nav).getByRole('button', { name: /Permisos/ }))
    expect(await within(nav).findByRole('alert')).toHaveTextContent('No se pudo abrir la pantalla del motor. The engine has no window to open it.')
  })
})

describe('permissions · changes to confirm', () => {
  it('warns in plain words what is lost and that there is already a copy, without the technical line removal_waits', async () => {
    const fake = new FakeEngine()
    seed(fake)
    renderApp(fake)
    await screen.findByText('2 records')
    expect(screen.queryByRole('status', { name: 'Changes to confirm' })).toBeNull()
    act(() => void fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 }))
    const notice = await screen.findByRole('status', { name: 'Changes to confirm' })
    expect(notice).toHaveTextContent('The field “Cost” was removed from “Notes”: this change deletes 40 values; a copy is already saved. Nothing changes until you confirm.')
    // The field keeps being served while it waits, and the engine's technical line is not repeated.
    expect(screen.queryByText('removal_waits')).toBeNull()
    expect(screen.queryByRole('alert', { name: 'Some app files have problems' })).toBeNull()
    expect(screen.queryByRole('status', { name: /Notes about the app files/ })).toBeNull()
  })

  it('a value is said in the singular and a whole screen, as a screen', async () => {
    const fake = new FakeEngine()
    fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 1 })
    fake.addPendingChange({ screen: 'app.tags', valuesLost: 12 })
    renderApp(fake)
    const notice = await screen.findByRole('status', { name: 'Changes to confirm' })
    expect(notice).toHaveTextContent('this change deletes 1 value;')
    expect(notice).toHaveTextContent('The screen “Tags” was removed: this change deletes 12 values; a copy is already saved.')
    expect(within(notice).getAllByRole('button', { name: 'Review and confirm' })).toHaveLength(2)
  })

  it('with the count withheld from the person it says no number: it says it in words and sends to the engine\'s screen', async () => {
    const fake = new FakeEngine()
    fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40, countsWithheld: true })
    fake.addPendingChange({ screen: 'app.tags', valuesLost: 12, countsWithheld: true })
    renderApp(fake)
    const notice = await screen.findByRole('status', { name: 'Changes to confirm' })
    expect(notice).toHaveTextContent('reserved to the person')
    expect(notice).toHaveTextContent("The engine's screen shows how many.")
    expect(notice.textContent).not.toMatch(/\d+ values?|\b0\b/)
    expect(within(notice).getAllByRole('button', { name: 'Review and confirm' })).toHaveLength(2)
  })

  it('with the count withheld, in Spanish', async () => {
    const fake = new FakeEngine()
    fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40, countsWithheld: true })
    renderApp(fake, { language: 'es' })
    const notice = await screen.findByRole('status', { name: 'Cambios por confirmar' })
    expect(notice).toHaveTextContent('reservado a la persona')
    expect(notice).toHaveTextContent('La pantalla del motor muestra cuántos.')
    expect(notice.textContent).not.toMatch(/\d+ valor/)
  })

  it('in Spanish it comes out as the specification example', async () => {
    const fake = new FakeEngine()
    fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    renderApp(fake, { language: 'es' })
    const notice = await screen.findByRole('status', { name: 'Cambios por confirmar' })
    expect(notice).toHaveTextContent('Se quitó el campo «Costo» de «Notas»: este cambio borra 40 valores; ya guardé una copia. Nada cambia hasta que lo confirmes.')
    expect(within(notice).getByRole('button', { name: 'Revisar y confirmar' })).toBeInTheDocument()
  })

  it('the button asks for the engine\'s confirmation screen with that change, and the page confirms nothing', async () => {
    const fake = new FakeEngine()
    const first = fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    const second = fake.addPendingChange({ screen: 'app.notes', field: 'due', valuesLost: 2 })
    const user = userEvent.setup()
    renderApp(fake)
    const notice = await screen.findByRole('status', { name: 'Changes to confirm' })
    const buttons = within(notice).getAllByRole('button', { name: 'Review and confirm' })
    await user.click(buttons[1]!)
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'pending-changes', args: { focus: second.id } }]))
    await user.click(buttons[0]!)
    await waitFor(() => expect(fake.panels.at(-1)).toEqual({ panel: 'pending-changes', args: { focus: first.id } }))
    // Nothing changed: the person has not confirmed and the page cannot do it for them.
    expect(fake.pendingChanges).toHaveLength(2)
    expect(fake.screen('app.notes').fields!.some((f) => f.name === 'cost')).toBe(true)
    neverOwner(fake)
  })

  it('it withdraws on its own when the person confirms in the engine: the field is no longer there and the notice goes', async () => {
    const fake = new FakeEngine()
    const change = fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    renderApp(fake)
    await screen.findByRole('status', { name: 'Changes to confirm' })
    act(() => fake.confirmPending(change.id))
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Changes to confirm' })).toBeNull())
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /Cost/ })).toBeNull())
  })

  it('it withdraws on its own when the person rejects: the file notice stays, not the confirm one', async () => {
    const fake = new FakeEngine()
    const change = fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    renderApp(fake)
    await screen.findByRole('status', { name: 'Changes to confirm' })
    act(() => fake.rejectPending(change.id))
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Changes to confirm' })).toBeNull())
    const notes = await screen.findByRole('status', { name: /Notes about the app files/ })
    expect(notes).toHaveTextContent('change_rejected')
    // The field stays.
    expect(await screen.findByRole('columnheader', { name: /Cost/ })).toBeInTheDocument()
  })

  it('it withdraws on its own when the file brings the field back', async () => {
    const fake = new FakeEngine()
    const change = fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    renderApp(fake)
    await screen.findByRole('status', { name: 'Changes to confirm' })
    act(() => fake.fileBringsBack(change.id))
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Changes to confirm' })).toBeNull())
    expect(screen.queryByRole('status', { name: /Notes about the app files/ })).toBeNull()
    expect(await screen.findByRole('columnheader', { name: /Cost/ })).toBeInTheDocument()
  })

  it('an engine restart does not duplicate the notice: it is computed, not accumulated', async () => {
    const fake = new FakeEngine()
    fake.addPendingChange({ screen: 'app.notes', field: 'cost', valuesLost: 40 })
    renderApp(fake)
    await screen.findByRole('status', { name: 'Changes to confirm' })
    act(() => fake.resync())
    await waitFor(() => expect(fake.requests.filter((r) => r.path.endsWith('/status')).length).toBeGreaterThan(1))
    expect(within(screen.getByRole('status', { name: 'Changes to confirm' })).getAllByRole('listitem')).toHaveLength(1)
  })
})
