import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { atomEntry, FakeEngine, renderApp } from '@villapps/base/testing'
import overview from './screen.json'

// The whole example, through the usual door: the menu opens it, the shell finds it because its View.tsx sits next to
// its screen.json, and the query stays up to date without reloading. It only runs when what is shown is the example.
describe.skipIf(process.env.VILLAPPS_TEST_APP !== 'example')('example · notes overview', () => {
  function engine() {
    const fake = new FakeEngine()
    fake.minRefetchMs = 20
    fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.overview', ref: 'screen:app.overview' as never, file: 'app/screens/overview/screen.json', definition: overview as never }))
    ;(fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries.push({ label: 'Overview', screen: 'app.overview' })
    return fake
  }

  it('the menu opens it, its View.tsx renders it and it updates by itself when the notes change', async () => {
    const fake = engine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1 })
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /Overview/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    expect(await screen.findByRole('cell', { name: 'open' })).toBeInTheDocument()
    expect(await screen.findByText('1 notes in all')).toBeInTheDocument()
    const readsBefore = fake.reads.length
    // The capture screen was not opened, and no list was read to render this.
    expect(fake.requests.some((r) => r.path.endsWith('/screens/app.overview/records'))).toBe(false)

    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => {
      fake.insert('notes', { title: 'b', status: 'done', priority: 4 })
      fake.notify({ tables: ['notes'] })
    })
    expect(await screen.findByText('2 notes in all')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'done' })).toBeInTheDocument()
    expect(fake.reads.length).toBe(readsBefore + 1)
    expect(fake.reads.at(-1)!.map((q) => q.id)).toEqual(['app.notes_by_status'])
  })

  it('the parameter changes the query and its texts come out in the language of the person', async () => {
    const fake = engine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1 })
    fake.insert('notes', { title: 'b', status: 'done', priority: 4 })
    renderApp(fake, { language: 'es' })
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /Overview/ }))
    expect(await screen.findByText('2 notas en total')).toBeInTheDocument()
    const input = screen.getByLabelText('Prioridad mínima')
    await user.clear(input)
    await user.type(input, '3')
    expect(await screen.findByText('1 notas en total')).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'open' })).toBeNull()
    expect(fake.reads.at(-1)![0]!.params).toEqual({ min_priority: 3 })
  })

  it('if the person denied the AI a field that the query reads, the error shows in its place with the atom and the rest of the app carries on', async () => {
    const fake = engine()
    fake.defineQuery({ id: 'app.notes_by_status', tablesRead: ['notes'], columns: [{ name: 'status', type: 'text' }, { name: 'total', type: 'integer' }], params: [{ name: 'min_priority', type: 'integer', default: 0 }], reads: ['field:app.notes.priority'], run: () => [] })
    fake.deny('field:app.notes.priority')
    renderApp(fake)
    const user = userEvent.setup()
    const nav = await screen.findByRole('navigation')
    await user.click(within(nav).getByRole('link', { name: /Overview/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Denied fields in notes: priority.')
    expect(within(alert).getByText('field:app.notes.priority')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: 'Read again' })).toBeInTheDocument()
    // The navigation and the other screens keep working.
    await user.click(within(nav).getByRole('link', { name: /Notes/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
  })
})
