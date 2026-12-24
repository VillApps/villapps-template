import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { EngineProvider } from './EngineContext'
import { useQuery } from './useQuery'

function Counts({ minPriority = 0 }: { minPriority?: number }) {
  const { records, loading, refreshing, error } = useQuery('app.notes_by_status', { min_priority: minPriority })
  if (error && records.length === 0) return <p role="alert">{error.message}</p>
  if (loading) return <p>loading</p>
  return (
    <div data-refreshing={refreshing}>
      {records.map((r) => (
        <p key={String(r.status)}>{`${r.status}=${r.total}`}</p>
      ))}
    </div>
  )
}

function Tags() {
  const { records } = useQuery('app.tag_names')
  return <p>{`tags:${records.map((r) => r.name).join(',')}`}</p>
}

/** The change stream is already open: an earlier notice would reach nobody. */
const streamOpen = (fake: FakeEngine) => waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))

function mount(fake: FakeEngine, ui: React.ReactNode, strict = false) {
  fake.minRefetchMs = 20
  const tree = (
    <EngineProvider client={fake.client()} appId={fake.appId}>
      {ui}
    </EngineProvider>
  )
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree)
}

describe('useQuery', () => {
  it('waits for the new app limits before re-reading an atom change', async () => {
    const fake = new FakeEngine()
    fake.minRefetchMs = 0
    const client = fake.client()
    render(<EngineProvider client={client} appId={fake.appId}><Counts /></EngineProvider>)
    await streamOpen(fake)
    await waitFor(() => expect(fake.reads).toHaveLength(1))
    const getStatus = client.getStatus.bind(client)
    let resume!: () => void
    const gate = new Promise<void>((resolve) => { resume = resolve })
    let waiting = false
    client.getStatus = async (app) => {
      waiting = true
      await gate
      return { ...(await getStatus(app)), query_timeout_ms: 210_000 }
    }
    fake.insert('notes', { title: 'after', status: 'open' })
    act(() => { fake.notify({ tables: ['notes'], atoms_changed: true }) })
    await waitFor(() => expect(waiting).toBe(true))
    expect(fake.reads).toHaveLength(1)
    await act(async () => { resume() })
    expect(await screen.findByText('open=1')).toBeInTheDocument()
    expect(fake.reads).toHaveLength(2)
  })

  it('reads the query, renders it and stays up to date without reloading when the engine notifies', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1 })
    mount(fake, <Counts />)
    expect(await screen.findByText('open=1')).toBeInTheDocument()
    expect(fake.reads).toHaveLength(1)
    await streamOpen(fake)

    act(() => {
      fake.insert('notes', { title: 'b', status: 'open', priority: 2 })
      fake.insert('notes', { title: 'c', status: 'done' })
      fake.notify({ tables: ['notes'] })
    })
    expect(await screen.findByText('open=2')).toBeInTheDocument()
    expect(screen.getByText('done=1')).toBeInTheDocument()
    expect(fake.reads).toHaveLength(2)
    expect(fake.reads[1]!.map((q) => q.id)).toEqual(['app.notes_by_status'])
  })

  it('only what the change reaches is re-read: an unrelated table does not touch the query', async () => {
    const fake = new FakeEngine()
    mount(
      fake,
      <>
        <Counts />
        <Tags />
      </>,
    )
    expect(await screen.findByText('tags:')).toBeInTheDocument()
    await waitFor(() => expect(fake.reads).toHaveLength(1))
    // The two queries were requested together, in a single read.
    expect(fake.reads[0]!.map((q) => q.id).sort()).toEqual(['app.notes_by_status', 'app.tag_names'])
    await streamOpen(fake)

    act(() => {
      fake.insert('tags', { name: 'urgente' })
      fake.notify({ tables: ['tags'] })
    })
    expect(await screen.findByText('tags:urgente')).toBeInTheDocument()
    expect(fake.reads).toHaveLength(2)
    expect(fake.reads[1]!.map((q) => q.id)).toEqual(['app.tag_names'])
  })

  it('a new parameter is another read; the same params object on another render does not re-read', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1 })
    fake.insert('notes', { title: 'b', status: 'open', priority: 4 })
    function Host() {
      const [min, setMin] = useState(0)
      const [, rerender] = useState(0)
      return (
        <>
          <button onClick={() => setMin(3)}>raise</button>
          <button onClick={() => rerender((n) => n + 1)}>repaint</button>
          <Counts minPriority={min} />
        </>
      )
    }
    const user = userEvent.setup()
    mount(fake, <Host />)
    expect(await screen.findByText('open=2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'repaint' }))
    await user.click(screen.getByRole('button', { name: 'repaint' }))
    expect(fake.reads).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'raise' }))
    expect(await screen.findByText('open=1')).toBeInTheDocument()
    expect(fake.reads.at(-1)![0]!.params).toEqual({ min_priority: 3 })
  })

  it('a query error is reported with the engine message, without bringing the screen down', async () => {
    const fake = new FakeEngine()
    fake.entry('app.notes_by_status').granted = false
    mount(fake, <Counts />)
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not allowed to use app.notes_by_status.')
  })

  it('a resync re-reads everything and renders again', async () => {
    const fake = new FakeEngine()
    mount(fake, <Counts />)
    await waitFor(() => expect(fake.reads).toHaveLength(1))
    await streamOpen(fake)
    fake.insert('notes', { title: 'z', status: 'done' })
    act(() => fake.resync())
    expect(await screen.findByText('done=1')).toBeInTheDocument()
    expect(fake.reads).toHaveLength(2)
  })

  it('an atoms change re-reads the queries on display (the SQL may have changed)', async () => {
    const fake = new FakeEngine()
    mount(fake, <Counts />)
    await waitFor(() => expect(fake.reads).toHaveLength(1))
    await streamOpen(fake)
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(fake.reads).toHaveLength(2))
  })

  it('in strict mode (mounts, unmounts and mounts again) it leaves no extra reads and does not end up without data', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open' })
    mount(fake, <Counts />, true)
    expect(await screen.findByText('open=1')).toBeInTheDocument()
    expect(fake.reads).toHaveLength(1)
  })

  it('when the screen unmounts it stops reading it', async () => {
    const fake = new FakeEngine()
    function Toggle() {
      const [on, setOn] = useState(true)
      return (
        <>
          <button onClick={() => setOn(false)}>hide</button>
          {on ? <Counts /> : null}
        </>
      )
    }
    const user = userEvent.setup()
    mount(fake, <Toggle />)
    await waitFor(() => expect(fake.reads).toHaveLength(1))
    await streamOpen(fake)
    await user.click(screen.getByRole('button', { name: 'hide' }))
    act(() => fake.notify({ tables: ['notes'] }))
    await new Promise((r) => setTimeout(r, 120))
    expect(fake.reads).toHaveLength(1)
  })
})
