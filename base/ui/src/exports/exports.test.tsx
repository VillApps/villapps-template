import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VillappsWindow, WindowAnswer } from '../../../sdk'
import { exportsApi, ExportError, fileNameOf } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { atomEntry } from '../../../testing/fixtures'
import { renderApp } from '../../../testing/render'
import { EngineProvider } from '../engine/EngineContext'
import { render } from '@testing-library/react'
import { Report } from '../reports/Report'
import type { ReportDefinition } from '../reports/types'
import { fileStem, legendOf, standaloneSvg, wrap } from './png'
import { ScreenContext } from './ScreenContext'

afterEach(() => {
  cleanup()
  delete window.__VILLAPPS_WINDOW__
  vi.restoreAllMocks()
})

/** What the page would download: the name and the text of each file. */
function downloads() {
  const saved: Array<{ name: string; blob: Blob }> = []
  const blobs = new Map<string, Blob>()
  let n = 0
  URL.createObjectURL = (b: Blob | MediaSource) => {
    const url = `blob:${++n}`
    blobs.set(url, b as Blob)
    return url
  }
  URL.revokeObjectURL = () => undefined
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) saved.push({ name: this.download, blob: blobs.get(this.href)! })
  })
  return saved
}

function windowOf(answer: Partial<WindowAnswer> = {}) {
  const calls: unknown[][] = []
  const done = (verb: string) => (...args: unknown[]) => {
    calls.push([verb, ...args])
    return Promise.resolve({ id: 1, verb, result: 'done', ...answer } as WindowAnswer)
  }
  window.__VILLAPPS_WINDOW__ = { print: done('print'), pdf: done('pdf'), export: done('export') } as VillappsWindow
  return calls
}

const seeded = () => {
  const fake = new FakeEngine()
  for (let i = 0; i < 40; i++) fake.insert('notes', { title: `n${i}`, status: i % 2 ? 'open' : 'done', priority: 1 + (i % 5) })
  return fake
}
const exportButton = () => screen.findByRole('button', { name: /^Export$/ })

describe('exporting a list', () => {
  it('exports all rows with the current search and order, only the visible columns, and says how many', async () => {
    const saved = downloads()
    const fake = seeded()
    fake.deny('field:app.notes.cost')
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('n39')
    await user.click(screen.getByRole('button', { name: /^Title/ }))
    await user.type(screen.getByRole('searchbox'), 'n1')
    await waitFor(() => expect(screen.getByText(/^11 /)).toBeInTheDocument())
    await user.click(await exportButton())
    await user.click(screen.getByRole('button', { name: /^CSV/ }))
    expect(await screen.findByText(/^Rows exported: 11 — Notes\.csv$/)).toBeInTheDocument()
    expect(fake.exported).toEqual([{ list: 'app.notes', body: { format: 'csv', columns: ['id', 'title', 'status', 'priority', 'due', 'pinned', 'parent', 'tags'], search: 'n1', order: 'title', language: 'en' } }])
    expect(saved[0]!.name).toBe('Notes.csv')
    expect(saved[0]!.blob.size).toBeGreaterThan(0)
  })

  it('with zero rows it says so', async () => {
    downloads()
    const fake = new FakeEngine()
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await exportButton())
    await user.click(screen.getByRole('button', { name: /^Excel/ }))
    expect(await screen.findByText(/only its headings: 0 rows/)).toBeInTheDocument()
  })

  it('without the permission there is no button; if it is removed with the list open, it goes away', async () => {
    const fake = seeded()
    renderApp(fake)
    await exportButton()
    act(() => fake.deny('action:app.notes.export'))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Export$/ })).toBeNull())
  })

  it('the engine rejection is stated with its rule and the missing atom', async () => {
    const fake = seeded()
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await exportButton())
    fake.exportFailure = { status: 413, code: 'payload_too_large', rule: 'export_too_large', message: 'The file is over 64 MiB.' }
    await user.click(screen.getByRole('button', { name: /^CSV/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The file is over 64 MiB.')
    expect(alert).toHaveTextContent('export_too_large')
  })

  it('inside a window the window saves it, with the same body', async () => {
    const calls = windowOf({ file: 'Notes (2).xlsx', rows: 40 })
    const fake = seeded()
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await exportButton())
    await user.click(screen.getByRole('button', { name: /^Excel/ }))
    expect(await screen.findByText('Rows exported: 40 — Notes (2).xlsx')).toBeInTheDocument()
    expect(calls).toEqual([['export', 'app.notes', expect.objectContaining({ format: 'xlsx', columns: expect.any(Array) })]])
    expect(fake.exported).toEqual([])
  })

  it('an engine without the capability offers nothing', async () => {
    const fake = seeded()
    const real = fake.fetch
    const client = fake.client()
    Object.assign(client, { fetchImpl: async (u: string, i: RequestInit) => {
      const r = await real(u, i)
      if (!String(u).endsWith('/v1')) return r
      const body = await r.json()
      return new Response(JSON.stringify({ ...body, capabilities: ['records'] }), { status: 200 })
    } })
    const { App } = await import('../App')
    render(<App client={client} appId={fake.appId} preferredLanguages={['en']} />)
    await screen.findByText('n39')
    expect(screen.queryByRole('button', { name: /^Export$/ })).toBeNull()
  })
})

const report: ReportDefinition = {
  indicators: [{ label: 'Notes', query: 'app.notes_by_status', column: 'total', calculation: 'sum' }],
  charts: [{ type: 'bar', title: 'By status', query: 'app.notes_by_status', x: 'status', series: [{ y: 'total', name: 'Total', aggregate: 'sum' }] }],
  tables: [{ title: 'Tags', query: 'app.tag_names', columns: [{ column: 'name' }] }],
} as unknown as ReportDefinition

let fakeClient: ReturnType<FakeEngine['client']> | null = null
function showReport(fake: FakeEngine, exports: string[] = ['app.notes_by_status', 'app.tag_names'], what: ReportDefinition = report) {
  fakeClient = fake.client('en')
  fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.board', ref: 'screen:app.board' as never, definition: { kind: 'screen', id: 'app.board', title: 'Board', view: 'custom', exports } as never }))
  return render(
    <EngineProvider client={fakeClient} appId={fake.appId}>
      <ScreenContext.Provider value="app.board">
        <Report report={what} title="Board" />
      </ScreenContext.Provider>
    </EngineProvider>,
  )
}
const article = (name: string) => screen.findByRole('article', { name })

describe('exporting a report', () => {
  it('each piece exports its query with the screen and its parameters; the report, its indicators data', async () => {
    downloads()
    const fake = seeded()
    const user = userEvent.setup()
    showReport(fake)
    const card = within(await article('By status'))
    await user.click(await card.findByRole('button', { name: 'Take out' }))
    await user.click(card.getByRole('button', { name: /^CSV/ }))
    expect(await card.findByText('Rows exported: 2 — app.notes_by_status.csv')).toBeInTheDocument()
    expect(fake.exported).toEqual([{ query: 'app.notes_by_status', body: { format: 'csv', screen: 'app.board', language: 'en' } }])
    await user.click(await exportButton())
    await user.click(screen.getByRole('button', { name: 'Notes: data as Excel' }))
    await waitFor(() => expect(fake.exported).toHaveLength(2))
  })

  it('a query the screen does not declare offers no data; a reserved piece offers nothing', async () => {
    const fake = seeded()
    const user = userEvent.setup()
    fake.entry('app.tag_names').granted = false
    showReport(fake, ['app.tag_names'])
    const card = within(await article('By status'))
    await user.click(await card.findByRole('button', { name: 'Take out' }))
    expect(card.queryByRole('button', { name: /^CSV/ })).toBeNull()
    // The chart is painted separately (its code loads when needed): the image is offered as soon as it exists.
    await waitFor(() => expect(card.getByRole('button', { name: 'PNG image' })).toBeEnabled(), { timeout: 8000 })
    expect(within(await article('Tags')).queryByRole('button', { name: 'Take out' })).toBeNull()
  })

  it('an empty chart offers no PNG', async () => {
    const fake = new FakeEngine()
    const user = userEvent.setup()
    showReport(fake)
    const card = within(await article('By status'))
    await user.click(await card.findByRole('button', { name: 'Take out' }))
    expect(card.queryByRole('button', { name: 'PNG image' })).toBeNull()
    expect(card.getByRole('button', { name: /^CSV/ })).toBeInTheDocument()
  })

  it.each([
    ['wrongly declared', { type: 'bar', limit: 99999 }],
    ['of a type that does not exist', { type: 'app.nothing' }],
  ])('a chart %s offers no PNG and says its status', async (_what, patch) => {
    const fake = seeded()
    const user = userEvent.setup()
    showReport(fake, undefined, { charts: [{ ...report.charts![0], ...patch }] } as never)
    const el = await article('By status')
    await waitFor(() => expect(el).toHaveAttribute('data-status', 'failed'), { timeout: 8000 })
    const card = within(el)
    await user.click(await card.findByRole('button', { name: 'Take out' }))
    expect(card.queryByRole('button', { name: 'PNG image' })).toBeNull()
    expect(card.getByRole('button', { name: /^CSV/ })).toBeInTheDocument()
  })

  it('while reading with other filters the previous image is not offered', async () => {
    const fake = seeded()
    const user = userEvent.setup()
    const { container } = showReport(fake, undefined, { ...report, filters: [{ type: 'choice', label: 'Least', param: 'min_priority', choices: [{ value: 3, label: 'High' }] }] } as never)
    const el = await article('By status')
    await waitFor(() => expect(el.querySelectorAll('rect[data-index]').length).toBeGreaterThan(0), { timeout: 8000 })
    const real = fake.fetch
    let release: () => void = () => undefined
    const held = new Promise<void>((r) => (release = r))
    Object.assign(fakeClient!, { fetchImpl: async (u: string, i: RequestInit) => {
      if (String(u).endsWith('/read')) await held
      return real(u, i)
    } })
    await user.selectOptions(within(container).getByRole('combobox', { name: 'Least' }), 'High')
    await waitFor(() => expect(el).toHaveAttribute('aria-busy', 'true'))
    await user.click(within(el).getByRole('button', { name: 'Take out' }))
    expect(within(el).getByRole('button', { name: 'PNG image' })).toBeDisabled()
    release()
    await waitFor(() => expect(within(el).getByRole('button', { name: 'PNG image' })).toBeEnabled())
  })

  it('a reserved indicator does not offer its data in the report menu', async () => {
    const fake = seeded()
    const user = userEvent.setup()
    fake.entry('app.tag_names')
    fake.defineQuery({ id: 'app.secret', tablesRead: ['notes'], columns: [{ name: 'n', type: 'integer' }], reads: ['field:app.notes.cost'], run: () => [[1]] })
    fake.deny('field:app.notes.cost')
    showReport(fake, ['app.notes_by_status', 'app.secret'], { indicators: [report.indicators![0], { label: 'Hidden', query: 'app.secret', column: 'n', aggregate: 'sum' }] } as never)
    await waitFor(async () => expect(await article('Hidden')).toHaveAttribute('data-withheld', 'true'))
    await user.click(await exportButton())
    expect(await screen.findByRole('button', { name: 'Notes: data as Excel' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Hidden/ })).toBeNull()
  })

  it('exporting does not lose focus, and the notice was already on the page when it says something', async () => {
    downloads()
    const fake = seeded()
    const user = userEvent.setup()
    showReport(fake)
    const card = within(await article('By status'))
    const button = await card.findByRole('button', { name: 'Take out' })
    const status = card.getByRole('status')
    expect(status).toBeEmptyDOMElement()
    await user.click(button)
    let release: () => void = () => undefined
    const held = new Promise<void>((r) => (release = r))
    const real = fake.fetch
    Object.assign(fakeClient!, { fetchImpl: async (u: string, i: RequestInit) => {
      if (String(u).endsWith('/export')) await held
      return real(u, i)
    } })
    card.getByRole('button', { name: /^CSV/ }).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'))
    expect(button).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(card.queryByRole('button', { name: /^CSV/ })).toBeNull()
    release()
    await waitFor(() => expect(status).toHaveTextContent(/^Rows exported: 2/))
    expect(button).toHaveFocus()
    expect(button).not.toHaveAttribute('aria-disabled')
  })

  it('a single slice is drawn: its image does not come out blank', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'a', status: 'open' })
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <Report report={{ charts: [{ type: 'donut', title: 'One', query: 'app.notes_by_status', x: 'status', series: [{ y: 'total', name: 'Total', aggregate: 'sum' }] }] } as never} />
      </EngineProvider>,
    )
    await article('One')
    const slice = await waitFor(() => {
      const found = document.querySelector('path[data-index="0"]')
      expect(found).not.toBeNull()
      return found!
    }, { timeout: 8000 })
    const [, from, to] = /^M(\S+) A\S+ 0 1 1 (\S+) L/.exec(slice.getAttribute('d')!)!
    expect(to).not.toBe(from)
  })

  it('outside a window, print and PDF say why not', async () => {
    const fake = seeded()
    const user = userEvent.setup()
    showReport(fake)
    await user.click(await exportButton())
    for (const name of ['Save as PDF', 'Print']) expect(screen.getByRole('button', { name })).toBeDisabled()
    expect(screen.getAllByText('Only from the VillApps window.')).toHaveLength(2)
  })

  it('in the window it asks the window for them, and what is denied or cancelled is reported', async () => {
    const calls = windowOf({ file: 'Board.pdf' })
    const fake = seeded()
    const user = userEvent.setup()
    showReport(fake)
    await user.click(await exportButton())
    await user.click(screen.getByRole('button', { name: 'Save as PDF' }))
    expect(await screen.findByText('Saved: Board.pdf')).toBeInTheDocument()
    expect(calls).toEqual([['pdf', 'app.board', undefined]])
    windowOf({ result: 'denied', rule: 'denied' })
    cleanup()
    showReport(seeded())
    await user.click(await exportButton())
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('export permission')
  })

  it('without the permission there is no button at all', async () => {
    const fake = seeded()
    showReport(fake)
    fake.deny('action:app.board.export')
    await article('By status')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Export|Take out/ })).toBeNull())
  })

  it('in another person\'s app window the image is not offered', async () => {
    windowOf()
    const fake = seeded()
    fake.me = { ...fake.me, door: 'network' }
    const user = userEvent.setup()
    showReport(fake)
    const card = within(await article('By status'))
    await user.click(await card.findByRole('button', { name: 'Take out' }))
    expect(card.getByRole('button', { name: /^CSV/ })).toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'PNG image' })).toBeNull()
  })

  it('the printout carries the date and the applied filters', async () => {
    const fake = seeded()
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <Report report={{ ...report, filters: [{ type: 'choice', label: 'Least', param: 'min_priority', choices: [{ value: 3, label: 'High' }], default: 3 }, { type: 'number', label: 'Unset', param: 'other' }].slice(0, 1) } as never} title="Board" />
      </EngineProvider>,
    )
    await article('By status')
    await waitFor(() => expect(document.querySelector('.report-print')).toHaveTextContent('Least: High'))
    expect(document.querySelector('.report-print')).toHaveTextContent(String(new Date().getFullYear()))
  })
})

describe('a chart image', () => {
  it('carries the styles inline and not the classes nor what is dragged; the legend goes without the turned-off items', () => {
    document.body.innerHTML = `<article class="chart-card"><style>.x{fill:rgb(1, 2, 3)}</style>
      <svg viewBox="0 0 640 320"><rect class="x" onclick="a()"/><rect class="chart-brush"/></svg>
      <ul class="chart-legend"><li><button aria-pressed="true"><span class="chart-swatch" style="background-color: rgb(9, 9, 9)"></span>One</button></li><li><button aria-pressed="false">Two</button></li></ul></article>`
    const svg = document.querySelector('svg')!
    const out = standaloneSvg(svg)
    expect(out.markup).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(out.markup).not.toMatch(/class=|onclick|chart-brush/)
    expect(out.markup.match(/<rect/g)).toHaveLength(1)
    expect(legendOf(svg)).toEqual([{ name: 'One', color: 'rgb(9, 9, 9)' }])
    document.body.innerHTML = ''
  })

  it('the title is split into lines and gives a valid file name', () => {
    expect(wrap('uno dos tres', 7, (s) => s.length)).toEqual(['uno dos', 'tres'])
    expect(fileStem(' Ventas: 10/2026?. ')).toBe('Ventas 10 2026')
    expect(fileStem('///')).toBe('chart')
  })
})

describe('sdk · export', () => {
  it('reads the file name as the engine sends it', () => {
    expect(fileNameOf(`attachment; filename="a.csv"; filename*=UTF-8''a%C3%B1o.csv`)).toBe('año.csv')
    expect(fileNameOf('attachment; filename="a \\"b\\".csv"')).toBe('a "b".csv')
    expect(fileNameOf(null)).toBeNull()
  })

  it('a response without how many rows it carries is not taken as valid', async () => {
    const fake = seeded()
    const client = fake.client()
    Object.assign(client, { fetchImpl: async () => new Response('x', { status: 200 }) })
    const error = await exportsApi(client, fake.appId, { window: null }).list('app.notes', { format: 'csv' }).catch((e) => e)
    expect(error).toBeInstanceOf(ExportError)
    expect(error.rule).toBe('unexpected_response')
  })
})
