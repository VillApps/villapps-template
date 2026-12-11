import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { EngineProvider } from './EngineContext'
import { useQuery } from './useQuery'

const atomReads = (fake: FakeEngine) => fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/atoms')).length
const listReads = (fake: FakeEngine) => fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/screens/app.notes/records')).length
const deadline = { timeout: 4000 }

/** The page has already read everything, opened the stream and re-read what the first open asks for: what follows is an idle page. */
async function idle(fake: FakeEngine) {
  await waitFor(() => expect(fake.streams.length).toBe(1))
  await waitFor(() => expect(atomReads(fake)).toBe(2))
}

describe('change stream reconnection · the page re-reads everything without any notice in between', () => {
  it('idle page, the stream drops, a record comes in and a screen file changes: on return, the list and the menu show the new content', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Before', status: 'open' })
    renderApp(fake)
    expect(await screen.findByText('Before')).toBeInTheDocument()
    await idle(fake)
    const nav = screen.getByRole('navigation', { name: 'App menu' })
    expect(within(nav).queryByRole('link', { name: /Projects/ })).toBeNull()
    const atomsBefore = atomReads(fake)
    const listBefore = listReads(fake)

    fake.dropStreams()
    // Without a stream nobody finds out: the AI captures a record through the connector and edits a screen file and a menu file.
    fake.insert('notes', { title: 'Captured while down', status: 'open' })
    fake.atoms.push({
      ...fake.entry('app.tags'),
      id: 'app.projects',
      ref: 'screen:app.projects' as never,
      file: 'app/screens/projects/screen.json',
      definition: { kind: 'screen', id: 'app.projects', title: 'Projects', table: 'projects', fields: [{ name: 'name', label: 'Name', type: 'text' }], list: { columns: ['id', 'name'] } } as never,
    })
    const menu = fake.entry('app.main').definition as unknown as { entries: unknown[] }
    fake.setDefinition('app.main', { ...menu, entries: [...menu.entries, { label: 'Projects', screen: 'app.projects' }] })

    await waitFor(() => expect(fake.streams.length).toBe(2), deadline)
    // It reopened without `Last-Event-ID` (it had not seen any notice): nothing proves continuity, so everything was re-read.
    expect(fake.streams[1]!.lastEventId).toBeNull()
    expect(await screen.findByText('Captured while down', {}, deadline)).toBeInTheDocument()
    expect(await within(nav).findByRole('link', { name: /Projects/ }, deadline)).toBeInTheDocument()
    // Only once: one atoms read and one list read per reconnection.
    expect(atomReads(fake)).toBe(atomsBefore + 1)
    expect(listReads(fake)).toBe(listBefore + 1)
  })

  it('what the person types in an open form is still there after the re-read', async () => {
    const fake = new FakeEngine()
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    await idle(fake)
    await user.click(screen.getByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Notes/ })
    await user.type(await within(form).findByLabelText(/Title/), 'Half written')
    const atomsBefore = atomReads(fake)

    fake.dropStreams()
    fake.insert('notes', { title: 'Someone else', status: 'open' })
    await waitFor(() => expect(atomReads(fake)).toBe(atomsBefore + 1), deadline)
    expect(await screen.findByText('Someone else', { selector: '.cell-text' }, deadline)).toBeInTheDocument()
    expect(within(screen.getByRole('form', { name: /New: Notes/ })).getByLabelText(/Title/)).toHaveValue('Half written')
  })

  it('useQuery shows the new state after the stream returns', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open' })
    fake.minRefetchMs = 20
    function Counts() {
      const { records } = useQuery('app.notes_by_status')
      return <p data-testid="counts">{records.map((r) => `${r.status}=${r.total}`).join(',')}</p>
    }
    render(
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <Counts />
      </EngineProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('counts')).toHaveTextContent('open=1'))
    await idle(fake)

    fake.dropStreams()
    act(() => {
      fake.insert('notes', { title: 'b', status: 'open' })
      fake.insert('notes', { title: 'c', status: 'done' })
    })
    await waitFor(() => expect(screen.getByTestId('counts')).toHaveTextContent('done=1,open=2'), deadline)
  })
})
