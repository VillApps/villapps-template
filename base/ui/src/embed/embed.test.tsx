import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineError, type AppInfo, type EngineInfo } from '../../../sdk'
import { atomEntry } from '../../../testing/fixtures'
import { FakeEngine } from '../../../testing/fake-engine'
import { mount, type EmbedHandle, type EmbedHost } from '../embed'
import type { EmbedState } from './host'

// The embedded entry end to end: `send` forwards to the fake engine with the session, as the phone would.

vi.mock('../views/sources', () => ({
  viewLoaders: {
    '/x/app/screens/board/View.tsx': async () => {
      const { createElement } = await import('react')
      const { useEngine, useExport, PanelButton, EngineErrorNotice, WithheldField } = await import('../../../public')
      return {
        default: () => {
          const { connection, info } = useEngine()
          const exp = useExport()
          return createElement('div', null,
            createElement('p', null, `board ${connection} ${exp.ready} ${exp.allowed} ${exp.error} ${exp.canPrint}`),
            createElement('p', null, info!.capabilities.join(' ')),
            createElement(PanelButton, { panel: 'grants', children: 'grants' }),
            createElement(WithheldField, { name: 'x', title: 'Salary', screenId: 'app.notes', recordId: 1 }),
            createElement(EngineErrorNotice, { error: new EngineError(422, 'query_failed', 'source', [{ rule: 'source_pending_connection', message: 'm' }]) }))
        },
      }
    },
    '/x/app/screens/list/View.tsx': async () => {
      const { createElement } = await import('react')
      const { useQuery } = await import('../../../public')
      return { default: () => createElement('p', null, `rows ${JSON.stringify(useQuery('app.notes_by_status').data?.rows ?? null)}`) }
    },
    '/x/app/screens/boom/View.tsx': async () => ({
      default: () => {
        throw new Error('kaboom in the view')
      },
    }),
    '/x/app/screens/unloadable/View.tsx': async () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    },
  },
}))
vi.mock('../reports/sources', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../reports/sources')>()),
  reportLoaders: {
    '/x/app/screens/sales/report.ts': async () => ({ default: { indicators: [{ query: 'app.notes_by_status', label: 'All notes', column: 'total', aggregate: 'sum' }], tables: [{ query: 'app.notes_by_status', title: 'The table', columns: ['status', 'total'] }] } }),
  },
}))
vi.mock('../panels/sources', () => ({
  panelLoaders: {
    '/x/app/screens/notes/Panel.tsx': async () => {
      const { createElement } = await import('react')
      return {
        default: ({ selection, refresh }: import('../panels/PanelHost').PanelProps) =>
          createElement('div', null, createElement('p', null, `panel ${selection.ids.join(',')} = ${selection.records.map((r) => String(r.title)).join('|')}`), createElement('button', { onClick: refresh }, 'reread')),
      }
    },
  },
}))

let fake: FakeEngine
let handle: EmbedHandle | null = null
let container: HTMLElement
beforeEach(() => {
  fake = new FakeEngine()
  for (const name of ['board', 'list', 'boom', 'unloadable', 'sales', 'nothing']) {
    fake.atoms.push(atomEntry({ kind: 'screen', id: `app.${name}`, ref: `screen:app.${name}` as never, file: `app/screens/${name}/screen.json`, definition: { kind: 'screen', id: `app.${name}`, title: name, view: 'custom', exports: ['app.notes_by_status'] } as never }))
  }
  container = document.createElement('div')
  document.body.append(container)
})
afterEach(() => {
  act(() => handle?.unmount())
  handle = null
  container.remove()
  vi.restoreAllMocks()
})

async function open(over: Partial<EmbedHost> = {}) {
  const states: EmbedState[] = []
  const app = { id: fake.appId, title: 'My app', status: 'approved', api_version: '1.0', language: 'en' } as unknown as AppInfo
  const engine = (await fake.client('en').getEngine()) as EngineInfo
  fake.requests.length = 0
  const host: EmbedHost = {
    app,
    engine,
    language: 'en',
    kind: 'screen',
    screen: 'app.board',
    send: async ({ method, path, headers, body }) => {
      const response = await fake.fetch(`${fake.door}${path}`, { method, headers: { ...headers, Authorization: `Bearer ${fake.token}` }, body: body ?? undefined })
      return { status: response.status, headers: Object.fromEntries(response.headers.entries()), body: await response.text() }
    },
    onState: (state) => states.push(state),
    ...over,
  }
  act(() => {
    handle = mount(container, host)
  })
  return { states }
}
const asked = () => fake.requests.map((r) => `${r.method} ${r.path.replace(`/v1/apps/${fake.appId}/`, '')}`)

describe('the embedded entry', () => {
  it('mounts a custom view without offering anything denied here and without requesting more than atoms and status', async () => {
    const { states } = await open()
    expect(await screen.findByText('board live true false null false')).toBeInTheDocument()
    expect(states).toEqual([{ state: 'ready' }])
    expect(screen.getByText(/^records batch/)).toHaveTextContent('records batch queries read files field-types-2 creations screen-pieces')
    expect(screen.getByText('Salary')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelector('.villapps-embed nav, .villapps-embed .shell')).toBeNull()
    expect(asked().sort()).toEqual(['GET atoms', 'GET status'])
    for (const r of fake.requests) expect(r.headers.get('Accept-Language')).toBe('en')
  })

  it('mounts a report with its figures, without export buttons, and `refresh` re-reads', async () => {
    fake.minRefetchMs = 0
    const { states } = await open({ screen: 'app.sales', language: 'es-MX' })
    const value = () => container.querySelector('.indicator-value')?.getAttribute('data-value')
    await waitFor(() => expect(value()).toBeTruthy())
    const before = Number(value())
    expect(document.documentElement.lang).toBe('es')
    expect(states).toEqual([{ state: 'ready' }])
    expect(container.querySelector('.export-menu')).toBeNull()
    expect(asked().sort()).toEqual(['GET atoms', 'GET status', 'POST read'])
    fake.insert('notes', { title: 'another', status: 'open', priority: 3 })
    act(() => handle!.refresh())
    await waitFor(() => expect(Number(value())).toBe(before + 1))
    expect(new Set(asked())).toEqual(new Set(['GET atoms', 'GET status', 'POST read']))
    expect(states).toEqual([{ state: 'ready' }])
  })

  it('a panel with more than a hundred chosen says how many it took out of how many', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => i + 1)
    await open({ kind: 'panel', screen: 'app.notes', ids })
    expect(await screen.findByRole('alert')).toHaveTextContent('Only 100 of the 101 chosen records were taken.')
    act(() => handle!.setIds(ids.slice(0, 100)))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('mounts a panel with the chosen records: reads each one, leaves out the one that is missing and re-reads them', async () => {
    const first = fake.insert('notes', { title: 'one' })
    const second = fake.insert('notes', { title: 'two' })
    const [a, b] = [first.id, second.id]
    const { states } = await open({ kind: 'panel', screen: 'app.notes', ids: [a, 9999] })
    expect(await screen.findByText(`panel ${a} = one`)).toBeInTheDocument()
    expect(states).toEqual([{ state: 'ready' }])
    expect(asked().sort()).toEqual(['GET atoms', `GET screens/app.notes/records/${a}`, 'GET screens/app.notes/records/9999', 'GET status'].sort())
    act(() => handle!.setIds([a, b]))
    expect(await screen.findByText(`panel ${a},${b} = one|two`)).toBeInTheDocument()
    first.title = 'changed'
    await userEvent.click(screen.getByRole('button', { name: 'reread' }))
    expect(await screen.findByText(`panel ${a},${b} = changed|two`)).toBeInTheDocument()
    second.title = 'again'
    act(() => handle!.refresh())
    expect(await screen.findByText(`panel ${a},${b} = changed|again`)).toBeInTheDocument()
    act(() => handle!.setIds([]))
    expect(await screen.findByText('panel =')).toBeInTheDocument()
    expect(states).toEqual([{ state: 'ready' }])
  })

  it.each([
    ['app.nothing', 'screen', /app\/screens\/nothing\/View\.tsx/],
    ['app.nowhere', 'screen', /app\.nowhere does not exist/],
    ['app.secret', 'screen', /app\.secret is not available/],
    ['app.tags', 'panel', /app\/screens\/tags\/Panel\.tsx/],
  ] as const)('says %s (%s) is missing', async (id, kind, text) => {
    const { states } = await open({ screen: id, kind })
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(states).toEqual([{ state: 'missing' }])
  })

  it.each([
    ['app.boom', 'kaboom in the view'],
    ['app.unloadable', 'The operation is insecure.'],
  ])('%s fails in its place and says so', async (id, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { states } = await open({ screen: id })
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(states).toEqual([{ state: 'failed', message }])
  })

  it('with no connection it says so, and `refresh` reopens it when it returns', async () => {
    let online = false
    fake.insert('notes', { title: 'one', status: 'open', priority: 1 })
    const real = fake.fetch
    const { states } = await open({
      screen: 'app.list',
      send: async ({ method, path, body }) => {
        if (!online) throw new Error('offline')
        const response = await real(`${fake.door}${path}`, { method, headers: { Authorization: `Bearer ${fake.token}` }, body: body ?? undefined })
        return { status: response.status, headers: {}, body: await response.text() }
      },
    })
    await screen.findByRole('button')
    expect(states).toEqual([{ state: 'failed', message: expect.any(String) }])
    online = true
    act(() => handle!.refresh())
    expect(await screen.findByText(/^rows \[\[/)).toBeInTheDocument()
    expect(states.at(-1)).toEqual({ state: 'ready' })
    // A later outage does not remove what is being shown.
    online = false
    await act(async () => handle!.refresh())
    expect(screen.getByText(/^rows \[\[/)).toBeInTheDocument()
    expect(states.at(-1)).toEqual({ state: 'ready' })
  })

  it('once unmounted it leaves nothing behind and notifies no more', async () => {
    const { states } = await open()
    await screen.findByText(/^board/)
    act(() => handle!.unmount())
    expect(container).toBeEmptyDOMElement()
    act(() => {
      handle!.refresh()
      handle!.setIds([1])
    })
    expect(states).toEqual([{ state: 'ready' }])
  })
})
