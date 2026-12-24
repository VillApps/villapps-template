import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { I18nProvider } from '../i18n/I18n'
import { viewLoaders } from '../views/sources'
import { ViewHost } from '../views/ViewHost'
import { EngineProvider, useChangeCounters, useEngine, type EngineCore } from './EngineContext'
import { useQuery } from './useQuery'

// jsdom cannot reload: everything is the real thing except the reload itself, which is counted.
const reload = vi.hoisted(() => vi.fn())
vi.mock('../views/stale', async (original) => {
  const real = await original<typeof import('../views/stale')>()
  return { ...real, reloadIfStale: ((error, reloaded, _, check) => real.reloadIfStale(error, reloaded, reload, check)) as typeof real.reloadIfStale }
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

describe('the app holds up and recovers', () => {
  it('200 notices at once do not break it and everything affected is re-read', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = new FakeEngine()
    fake.minRefetchMs = 20
    renderApp(fake)
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    await waitFor(() => expect(fake.requests.filter((r) => r.path.endsWith('/atoms')).length).toBe(2))
    // Outside `act`, as in the window: React repaints at its own pace.
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false
    fake.autoNotify = false
    fake.insert('notes', { title: 'Arrived with the burst', status: 'open' })
    const tables = ['notes', 'tags', 'secret', 'orders', 'events']
    let chunk = ''
    for (let n = 1; n <= 200; n += 1) chunk += `event: change\nid: ${n}\ndata: ${JSON.stringify({ seq: n, tables: [tables[n % 5]], atoms_changed: false })}\n\n`
    for (const controller of (fake as unknown as { controllers: Set<ReadableStreamDefaultController<Uint8Array>> }).controllers) controller.enqueue(new TextEncoder().encode(chunk))
    expect(await screen.findByText('Arrived with the burst', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(fake.streams.length).toBe(1)
    expect(errors).not.toHaveBeenCalled()
  })

  it('a burst of notices marks every affected table', async () => {
    const fake = new FakeEngine()
    let versions: Record<string, number> = {}
    function Versions() {
      versions = useChangeCounters().tableVersions
      return null
    }
    render(
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <Versions />
      </EngineProvider>,
    )
    await waitFor(() => expect(fake.streams.length).toBe(1))
    act(() => {
      for (const table of ['notes', 'tags', 'secret']) fake.notify({ tables: [table] })
    })
    await waitFor(() => expect(versions).toEqual({ notes: 1, tags: 1, secret: 1 }))
  })

  it('if the first request hangs it says so, cuts it and retries until it loads', async () => {
    vi.useFakeTimers()
    const fake = new FakeEngine()
    const real = fake.fetch
    let hung = true
    Object.assign(fake, {
      fetch: (async (input, init) =>
        hung
          ? new Promise<Response>((_, reject) => {
              // Like the real `fetch`: it hangs until aborted, and fails at once if it already was.
              const cut = () => reject(new DOMException('aborted', 'AbortError'))
              if (init?.signal?.aborted) cut()
              else init?.signal?.addEventListener('abort', cut)
            })
          : real(input, init)) as typeof fetch,
    })
    renderApp(fake, { language: 'es' })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(document.body.textContent).toContain('Se sigue intentando solo')
    hung = false
    await act(() => vi.advanceTimersByTimeAsync(40_000))
    expect(document.body.textContent).not.toContain('Se sigue intentando solo')
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })
})

/** What the engine answers instead of its own; `null` leaves it alone. */
type Instead = (path: string, init?: RequestInit) => Promise<Response> | Response | null

/** The fake engine behind a door the test can close, and a page that reads one query. */
function mounted() {
  vi.useFakeTimers()
  const fake = new FakeEngine()
  const real = fake.fetch
  const door = { instead: (() => null) as Instead }
  Object.assign(fake, { fetch: (async (input, init) => door.instead(String(input), init) ?? real(input, init)) as typeof fetch })
  const client = fake.client('es')
  const unfollow = client.followSession()
  const seen = {} as { engine: EngineCore; query: ReturnType<typeof useQuery> }
  function Probe() {
    seen.engine = useEngine()
    seen.query = useQuery('app.notes_by_status')
    return null
  }
  const view = render(
    <EngineProvider client={client} appId={fake.appId}>
      <Probe />
    </EngineProvider>,
  )
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const good = () => expect({ loadError: seen.engine.loadError, connection: seen.engine.connection, error: seen.query.error, data: (seen.query.data?.rows ?? []).length > 0 }).toEqual({ loadError: null, connection: 'live', error: null, data: true })
  return { fake, door, seen, pass, good, end: () => (view.unmount(), unfollow()) }
}

const away = () => Promise.reject(new TypeError('fetch failed'))
const lookAgain = () => act(() => void document.dispatchEvent(new Event('visibilitychange')))

describe('after a cut nothing false stays on screen', () => {
  it('engine down, the window is looked at, the engine returns', async () => {
    const { fake, door, seen, pass, good, end } = mounted()
    fake.insert('notes', { title: 'One', status: 'open' })
    await pass(1_000)
    fake.notify({ tables: ['notes'] })
    await pass(1_000)
    good()
    door.instead = away
    act(() => fake.dropStreams())
    await pass(3_000)
    lookAgain()
    await pass(3_000)
    // The connection is what is missing: the app and its data stay as they were.
    expect(seen.engine).toMatchObject({ connection: 'down', loadError: null })
    expect(seen.query.error).toBeNull()
    door.instead = () => null
    lookAgain()
    await pass(5_000)
    good()
    end()
  })

  it('session withdrawn, the window is looked at, the session is renewed', async () => {
    const { fake, seen, pass, good, end } = mounted()
    fake.insert('notes', { title: 'One', status: 'open' })
    await pass(1_000)
    fake.notify({ tables: ['notes'] })
    await pass(1_000)
    good()
    const session = fake.renewSession()
    await pass(5_000)
    lookAgain()
    await pass(5_000)
    expect(seen.engine.loadError).toBeNull()
    expect(seen.query.error).toBeNull()
    // What is asked for meanwhile does fail, and is read again with the new session.
    act(() => {
      seen.engine.queries.refetch('app.notes_by_status')
      void seen.engine.reload()
    })
    await pass(5_000)
    expect(seen.query.error?.status).toBe(401)
    expect((seen.query.data?.rows ?? []).length).toBeGreaterThan(0)
    act(() => fake.announceSession(session))
    await pass(5_000)
    good()
    end()
  })

  it('a re-read that fails with the stream open is tried again by itself, without an error', async () => {
    const { fake, door, seen, pass, end } = mounted()
    await pass(1_000)
    door.instead = (path) => (path.endsWith('/status') ? away() : null)
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await pass(1_500)
    expect(seen.engine).toMatchObject({ connection: 'live', loadError: null })
    fake.diagnostics = [{ file: 'app/x.json', rule: 'x', message: 'x', severity: 'warning' } as never]
    door.instead = () => null
    await pass(20_000)
    expect(seen.engine.status?.diagnostics).toHaveLength(1)
    end()
  })

  it('a link that needs more than the first deadline ends up loading', async () => {
    const { door, seen, pass, end } = mounted()
    let slow = true
    door.instead = (path, init) =>
      slow && path.endsWith('/status')
        ? new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              slow = false
              resolve(Response.json({ app: 'my_app', diagnostics: [], pending_changes: [] }))
            }, 40_000)
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(timer)
              reject(new DOMException('aborted', 'AbortError'))
            })
          })
        : null
    await pass(5 * 60_000)
    expect(seen.engine).toMatchObject({ loading: false, loadError: null })
    end()
  })

  it.each([
    { rule: undefined, text: 'The base is broken.', retried: false },
    { rule: 'host_unreachable', text: 'The other machine is off.', retried: true },
  ])('a 500 on the first load says why ($rule)', async ({ rule, text, retried }) => {
    vi.useFakeTimers()
    const fake = new FakeEngine()
    const real = fake.fetch
    let broken = true
    let asked = 0
    Object.assign(fake, {
      fetch: (async (input, init) => {
        if (!broken || !String(input).endsWith('/atoms')) return real(input, init)
        asked += 1
        return Response.json({ error: { code: 'internal_error', message: text, details: rule ? [{ rule, message: text }] : [] } }, { status: 500 })
      }) as typeof fetch,
    })
    const view = renderApp(fake, { language: 'es' })
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    const shown = () => document.body.textContent
    expect(shown()).toContain(text)
    expect(shown()).not.toContain('todavía no contesta')
    expect(shown()!.includes('Se sigue intentando solo')).toBe(retried)
    expect(shown()!.includes('Cargando…')).toBe(retried)
    // Without a retry, only the first read and that of the stream opening.
    if (retried) expect(asked).toBeGreaterThan(4)
    else expect(asked).toBe(2)
    broken = false
    if (retried) await act(() => vi.advanceTimersByTimeAsync(20_000))
    if (retried) expect(shown()).not.toContain(text)
    view.unmount()
  })

  it('a piece that could not be fetched during the cut is fetched when the engine is back', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = new FakeEngine()
    let down = false
    const real = fake.fetch
    Object.assign(fake, { fetch: (async (input, init) => (down ? away() : real(input, init))) as typeof fetch })
    const page = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({}, { status: 500 }))
    const path = '@test/screens/lost/View.tsx'
    viewLoaders[path] = async () => {
      if (down) throw new TypeError('Importing a module script failed.')
      return { default: () => <p>Here it is</p> }
    }
    const client = fake.client()
    const tree = (shown: boolean) => (
      <I18nProvider language="en" appLanguage="en">
        <EngineProvider client={client} appId={fake.appId}>
          {shown ? <ViewHost screenId="app.lost" screen={{ kind: 'screen', id: 'app.lost', title: 'x', view: 'custom' }} resetKey="same" /> : null}
        </EngineProvider>
      </I18nProvider>
    )
    const view = render(tree(false))
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    down = true
    act(() => fake.dropStreams())
    view.rerender(tree(true))
    await act(() => vi.advanceTimersByTimeAsync(3_000))
    expect(screen.getByRole('alert')).toHaveTextContent('Importing a module script failed.')
    expect(page).toHaveBeenCalledTimes(1)
    down = false
    // One for the stream to open and be painted; another for the piece it asks for then.
    await act(() => vi.advanceTimersByTimeAsync(15_000))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('Here it is')).toBeInTheDocument()
    view.unmount()
    delete viewLoaders[path]
  })

  it.each([
    { then: 'stays', reloads: 1 },
    { then: 'goes to another screen', reloads: 0 },
    { then: 'closes it', reloads: 0 },
  ])('a missing piece with a new version published: if the person $then before the check answers, $reloads reloads', async ({ then, reloads }) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    reload.mockClear()
    let answer = (_: Response) => {}
    const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    const gone = '@test/screens/gone/View.tsx'
    const form = '@test/screens/form/View.tsx'
    viewLoaders[gone] = () => Promise.reject(new TypeError('Importing a module script failed.'))
    viewLoaders[form] = async () => ({ default: () => <input aria-label="Note" /> })
    const tree = (name: string | null) => (
      <I18nProvider language="en" appLanguage="en">
        {name ? <ViewHost screenId={`app.${name}`} screen={{ kind: 'screen', id: `app.${name}`, title: 'x', view: 'custom' }} resetKey={name} /> : null}
      </I18nProvider>
    )
    const view = render(tree('gone'))
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1))
    if (then !== 'stays') view.rerender(tree(then === 'closes it' ? null : 'form'))
    if (then === 'goes to another screen') await screen.findByLabelText('Note')
    await act(async () => {
      answer(new Response('<script type="module" src="/assets/index-new.js"></script>', { headers: { 'Content-Type': 'text/html' } }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(reload).toHaveBeenCalledTimes(reloads)
    view.unmount()
    delete viewLoaders[gone]
    delete viewLoaders[form]
  })
})
