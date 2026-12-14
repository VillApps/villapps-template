import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { describe, expect, it } from 'vitest'
import { EngineClient } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { EngineProvider } from './EngineContext'
import { AUDIT_KEEP, useAudit, type UseAuditOptions } from './useAudit'

function Log(props: UseAuditOptions) {
  const { entries, loading, loadingMore, error, hasMore, loadMore, refetch } = useAudit(props)
  return (
    <div>
      <p data-testid="ids">{loading ? 'loading' : entries.map((e) => e.id).join(',')}</p>
      <p data-testid="flags">{`more=${hasMore} loadingMore=${loadingMore}`}</p>
      {error ? <p role="alert">{error.code}</p> : null}
      <button onClick={loadMore}>more</button>
      <button onClick={refetch}>refetch</button>
    </div>
  )
}

const streamOpen = (fake: FakeEngine) => waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
const ids = () => screen.getByTestId('ids').textContent
/** When the stream opens without `Last-Event-ID` the page re-reads everything once (including the audit log): that re-read is awaited before operating. */
const firstOpenRefresh = async (fake: FakeEngine) => {
  await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
  await waitFor(() => expect(fake.audits.length).toBeGreaterThanOrEqual(2))
}

function mount(fake: FakeEngine, ui: React.ReactNode, strict = false) {
  fake.minRefetchMs = 20
  const tree = (
    <EngineProvider client={fake.client()} appId={fake.appId}>
      {ui}
    </EngineProvider>
  )
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree)
}

function seeded(count: number): FakeEngine {
  const fake = new FakeEngine()
  fake.autoNotify = false
  for (let i = 1; i <= count; i++) fake.addAudit({ record: i })
  return fake
}

describe('useAudit', () => {
  it('reads the first page and loads the following ones without repeating or skipping entries', async () => {
    const fake = seeded(7)
    mount(fake, <Log limit={3} />)
    await waitFor(() => expect(ids()).toBe('7,6,5'))
    await firstOpenRefresh(fake)
    expect(screen.getByTestId('flags')).toHaveTextContent('more=true')
    const user = userEvent.setup()
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(ids()).toBe('7,6,5,4,3,2'))
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(ids()).toBe('7,6,5,4,3,2,1'))
    expect(screen.getByTestId('flags')).toHaveTextContent('more=false')
    // The first page, its re-read when the stream opens, and the next two.
    expect(fake.audits.map((a) => a.limit)).toEqual(['3', '3', '3', '3'])
  })

  it('a new write appears at the top without reloading and without losing what was already loaded', async () => {
    const fake = seeded(5)
    mount(fake, <Log limit={2} />)
    await waitFor(() => expect(ids()).toBe('5,4'))
    await firstOpenRefresh(fake)
    const user = userEvent.setup()
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(ids()).toBe('5,4,3,2'))
    await streamOpen(fake)
    act(() => {
      fake.addAudit({ record: 6 })
      fake.notify({ tables: ['notes'] })
    })
    await waitFor(() => expect(ids()).toBe('6,5,4,3,2'))
    // What comes next continues where it was: entry 1.
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(ids()).toBe('6,5,4,3,2,1'))
    expect(screen.getByTestId('flags')).toHaveTextContent('more=false')
  })

  it('with the view open while writes keep coming, the list does not grow without limit and "more" still follows without gaps or repeats', async () => {
    const fake = seeded(30)
    mount(fake, <Log limit={25} />)
    await waitFor(() => expect(ids()).toMatch(/^30,29/))
    await firstOpenRefresh(fake)
    let top = 30
    for (let round = 0; round < 12; round++) {
      act(() => {
        for (let i = 0; i < 20; i++) fake.addAudit({ record: ++top })
        fake.notify({ tables: ['notes'] })
      })
      await waitFor(() => expect(ids()!.startsWith(`${top},`)).toBe(true))
    }
    const shown = () => ids()!.split(',').map(Number)
    // It is cut where a read page ends: between the cap and the cap plus one page.
    const kept = shown().length
    expect(kept).toBeGreaterThanOrEqual(AUDIT_KEEP)
    expect(kept).toBeLessThan(AUDIT_KEEP + 25)
    expect(shown()).toEqual(Array.from({ length: kept }, (_, i) => top - i))
    // «More» brings the next older ones, with no gaps or repeats.
    await userEvent.setup().click(screen.getByText('more'))
    await waitFor(() => expect(shown().length).toBe(kept + 25))
    expect(shown()).toEqual(Array.from({ length: kept + 25 }, (_, i) => top - i))
  })

  it('with writes arriving while "more" loads on a trimmed list, the page is appended and the list stays bounded afterwards', async () => {
    const fake = seeded(30)
    // The following pages (with a cursor) wait for the test to release them.
    let release: () => void = () => {}
    let held = Promise.resolve()
    const fetchHeld: typeof fetch = async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url)
      const response = await fake.fetch(input, init)
      if (url.pathname.endsWith('/audit') && url.searchParams.has('cursor')) await held
      return response
    }
    fake.minRefetchMs = 20
    render(
      <EngineProvider client={new EngineClient({ door: fake.door, token: fake.token, fetch: fetchHeld })} appId={fake.appId}>
        <Log limit={25} />
      </EngineProvider>,
    )
    await waitFor(() => expect(ids()).toMatch(/^30,29/))
    await firstOpenRefresh(fake)
    let top = 30
    const writeRound = async (count: number) => {
      act(() => {
        for (let i = 0; i < count; i++) fake.addAudit({ record: ++top })
        fake.notify({ tables: ['notes'] })
      })
      await waitFor(() => expect(ids()!.startsWith(`${top},`)).toBe(true))
    }
    for (let round = 0; round < 12; round++) await writeRound(20)
    const shown = () => ids()!.split(',').map(Number)
    const contiguous = () => expect(shown()).toEqual(Array.from({ length: shown().length }, (_, i) => top - i))
    const before = shown().length
    expect(before).toBeLessThan(AUDIT_KEEP + 25)
    held = new Promise<void>((r) => (release = r))
    const user = userEvent.setup()
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=true'))
    // While «more» waits, writes arrive that grow the list.
    await writeRound(3)
    await act(async () => {
      release()
      await new Promise((r) => setTimeout(r, 30))
    })
    await waitFor(() => expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=false'))
    // The «more» page was added: the earlier ones, the 3 new ones and 25 older ones, with no gaps or repeats.
    expect(shown().length).toBe(before + 3 + 25)
    contiguous()
    // With the view still and continuous writes, the list is bounded again (up to where the person reached).
    const reach = shown().length
    for (let round = 0; round < 6; round++) await writeRound(20)
    expect(shown().length).toBeLessThan(reach + 25)
    contiguous()
    // And «more» continues right after the last one that remained.
    const now = shown().length
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(shown().length).toBe(now + 25))
    contiguous()
  })

  it('if more than one page slipped in between two reads, it starts over from the most recent', async () => {
    const fake = seeded(3)
    mount(fake, <Log limit={2} />)
    await waitFor(() => expect(ids()).toBe('3,2'))
    await streamOpen(fake)
    act(() => {
      for (let i = 4; i <= 8; i++) fake.addAudit({ record: i })
      fake.notify({ tables: ['notes'] })
    })
    await waitFor(() => expect(ids()).toBe('8,7'))
    expect(screen.getByTestId('flags')).toHaveTextContent('more=true')
  })

  it('changing the filter requests the list from scratch with that filter', async () => {
    const fake = seeded(4)
    fake.addAudit({ actor: { group: 'owner', via: 'app_page' }, record: 20 })
    fake.minRefetchMs = 20
    const client = fake.client()
    const tree = (group: string) => (
      <EngineProvider client={client} appId={fake.appId}>
        <Log group={group} limit={10} />
      </EngineProvider>
    )
    const view = render(tree('ai'))
    await waitFor(() => expect(ids()).toBe('4,3,2,1'))
    await firstOpenRefresh(fake)
    const before = fake.audits.length
    view.rerender(tree('owner'))
    await waitFor(() => expect(ids()).toBe('5'))
    // Each stream that opens re-reads its own once; no read goes back to the previous filter.
    expect(fake.audits.map((a) => a.group).filter((g, i, all) => g !== all[i - 1])).toEqual(['ai', 'owner'])
  })

  it('an engine error is reported, keeps the last good data and clears with the next good read', async () => {
    const fake = seeded(2)
    mount(fake, <Log />)
    await waitFor(() => expect(ids()).toBe('2,1'))
    await streamOpen(fake)
    fake.auditFailure = { status: 500, code: 'internal_error', message: 'boom' }
    act(() => {
      fake.addAudit({ record: 3 })
      fake.notify({ tables: ['notes'] })
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('internal_error')
    expect(ids()).toBe('2,1')
    fake.auditFailure = null
    await userEvent.setup().click(screen.getByText('refetch'))
    await waitFor(() => expect(ids()).toBe('3,2,1'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('several consecutive notices are merged into few reads and nothing is duplicated under StrictMode', async () => {
    const fake = seeded(2)
    mount(fake, <Log />, true)
    await waitFor(() => expect(ids()).toBe('2,1'))
    // StrictMode mounts twice (two reads) and the stream, when it opens, re-reads one more.
    await waitFor(() => expect(fake.audits.length).toBeGreaterThanOrEqual(3))
    const before = fake.audits.length
    act(() => {
      for (let i = 3; i <= 6; i++) {
        fake.addAudit({ record: i })
        fake.notify({ tables: ['notes'] })
      }
    })
    await waitFor(() => expect(ids()).toBe('6,5,4,3,2,1'))
    await new Promise((r) => setTimeout(r, 120))
    expect(fake.audits.length - before).toBeLessThanOrEqual(2)
    expect(ids()).toBe('6,5,4,3,2,1')
  })
  it('a re-read that leaves the list unchanged does not end the "more" page that is on its way', async () => {
    const fake = seeded(5)
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    const fetchHeld: typeof fetch = async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url)
      const response = await fake.fetch(input, init)
      if (url.pathname.endsWith('/audit') && url.searchParams.has('cursor')) await held
      return response
    }
    fake.minRefetchMs = 20
    render(
      <EngineProvider client={new EngineClient({ door: fake.door, token: fake.token, fetch: fetchHeld })} appId={fake.appId}>
        <Log limit={2} />
      </EngineProvider>,
    )
    await waitFor(() => expect(ids()).toBe('5,4'))
    await firstOpenRefresh(fake)
    const user = userEvent.setup()
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=true'))
    const before = fake.audits.length
    await user.click(screen.getByText('refetch'))
    await waitFor(() => expect(fake.audits.length).toBeGreaterThan(before))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=true')
    release()
    await waitFor(() => expect(ids()).toBe('5,4,3,2'))
    expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=false')
  })

  it('when the stream opens, re-reading the same atoms does not rebuild the list again', async () => {
    const fake = seeded(3)
    mount(fake, <Log limit={2} />)
    await waitFor(() => expect(ids()).toBe('3,2'))
    await firstOpenRefresh(fake)
    // The atoms from the re-read have arrived: with no changes, not one read more than the startup one and the stream one.
    await new Promise((r) => setTimeout(r, 120))
    expect(fake.audits).toHaveLength(2)
  })

  it('if the list starts over while "more" is loading, what arrives late is not appended and no entry is skipped', async () => {
    const fake = seeded(6)
    fake.minRefetchMs = 20
    // The following pages (with a cursor) wait until the test releases them.
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    const fetchHeld: typeof fetch = async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url)
      if (url.pathname.endsWith('/audit') && url.searchParams.has('cursor')) {
        const response = await fake.fetch(input, init)
        await held
        return response
      }
      return fake.fetch(input, init)
    }
    const client = new EngineClient({ door: fake.door, token: fake.token, fetch: fetchHeld })
    render(
      <EngineProvider client={client} appId={fake.appId}>
        <Log limit={2} />
      </EngineProvider>,
    )
    await waitFor(() => expect(ids()).toBe('6,5'))
    await firstOpenRefresh(fake)
    const user = userEvent.setup()
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=true'))
    // Meanwhile more than one page slips in: the list starts over from the most recent.
    act(() => {
      for (let i = 7; i <= 9; i++) fake.addAudit({ record: i })
      fake.notify({ tables: ['notes'] })
    })
    await waitFor(() => expect(ids()).toBe('9,8'))
    // The old page arrives late: it is not appended to the new list (it would leave a gap with 7, 6 and 5).
    await act(async () => {
      release()
      await new Promise((r) => setTimeout(r, 30))
    })
    await waitFor(() => expect(screen.getByTestId('flags')).toHaveTextContent('loadingMore=false'))
    expect(ids()).toBe('9,8')
    expect(screen.getByTestId('flags')).toHaveTextContent('more=true')
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(ids()).toBe('9,8,7,6'))
    await user.click(screen.getByText('more'))
    await waitFor(() => expect(ids()).toBe('9,8,7,6,5,4'))
  })
})
