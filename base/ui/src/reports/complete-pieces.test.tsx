import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { EngineProvider } from '../engine/EngineContext'
import { buildCatalog } from '../i18n/catalog'
import { I18nProvider } from '../i18n/I18n'
import { Report, type ReportProps } from './Report'
import { TYPING_MS } from './ReportFilters'
import type { PieceContext, ReportActionContext, ReportDefinition } from './types'

// The pieces that complete the reports (filters, grouped view, table, highlight, zoom, legend and action slots), with
// keyboard and accessible names, against the fake engine.

const ROWS: Array<[string, string, string, string]> = [
  ['North', 'A', '2026-01-15', '100.00'],
  ['North', 'B', '2026-02-10', '50.00'],
  ['South', 'A', '2026-01-20', '80.00'],
  ['South', 'C', '2026-03-05', '-20.00'],
  ['East', 'B', '2026-02-28', '40.00'],
]

function engine() {
  const fake = new FakeEngine()
  fake.minRefetchMs = 20
  fake.defineQuery({
    id: 'app.sales',
    tablesRead: ['sales'],
    columns: [
      { name: 'region', type: 'text' },
      { name: 'product', type: 'text' },
      { name: 'month', type: 'date' },
      { name: 'amount', type: 'decimal' },
    ],
    params: [
      { name: 'region', type: 'text' },
      { name: 'since', type: 'date' },
      { name: 'until', type: 'date' },
      { name: 'min', type: 'decimal' },
    ],
    reads: ['field:app.sales.amount'],
    run: (p) => ROWS.filter((r) => (!p.region || r[0] === p.region) && (!p.since || r[2] >= p.since) && (!p.until || r[2] <= p.until) && (p.min == null || Number(r[3]) >= Number(p.min))),
  })
  fake.defineQuery({ id: 'app.regions', tablesRead: ['sales'], columns: [{ name: 'region', type: 'text' }], run: () => [['South'], ['North'], ['East']] })
  fake.defineQuery({ id: 'app.months', tablesRead: ['sales'], columns: [{ name: 'm', type: 'text' }, { name: 'a', type: 'integer' }, { name: 'b', type: 'integer' }], run: () => 'ABCDEFGHIJ'.split('').map((m, i) => [m, i + 1, 10]) })
  return fake
}

function show(report: ReportDefinition, options: { fake?: FakeEngine; language?: string } & Partial<ReportProps> = {}) {
  const { fake = engine(), language = 'en', ...props } = options
  const view = render(
    <EngineProvider client={fake.client(language)} appId={fake.appId}>
      <I18nProvider language={language} appLanguage="en" catalog={buildCatalog()}>
        <Report report={report} {...props} />
      </I18nProvider>
    </EngineProvider>,
  )
  return { fake, user: userEvent.setup(), ...view }
}

const card = (name: string) => screen.findByRole('article', { name })
const q = { query: 'app.sales' }
const total = { ...q, label: 'Total', column: 'amount', aggregate: 'sum' as const }
const bar = { ...q, type: 'bar' as const, title: 'By region', x: 'region', series: [{ y: 'amount', name: 'Amount' }] }
const months = { query: 'app.months', type: 'bar' as const, title: 'Months', x: 'm', series: [{ y: 'a', name: 'Alpha' }, { y: 'b', name: 'Beta' }] }
const bars = (el: HTMLElement) => el.querySelectorAll('rect[data-index]')

afterEach(() => vi.restoreAllMocks())

describe('filter bar', () => {
  const region = { type: 'choice' as const, label: 'Region', param: 'region', options: { query: 'app.regions', column: 'region' } }

  it('what is chosen narrows every piece of the report, and removing it restores them', async () => {
    const { user } = show({ filters: [region], indicators: [total], charts: [bar], tables: [{ ...q, title: 'Rows', columns: ['product'] }] })
    expect(await within(await card('Total')).findByText('250')).toBeInTheDocument()
    const select = await screen.findByRole('combobox', { name: 'Region' })
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'East', 'North', 'South']))
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled()
    await user.selectOptions(select, 'North')
    expect(await within(await card('Total')).findByText('150')).toBeInTheDocument()
    await waitFor(async () => expect(bars(await card('By region'))).toHaveLength(1))
    expect(within(await card('Rows')).getAllByRole('row')).toHaveLength(3)
    expect(within(screen.getByRole('search')).getByRole('status')).toHaveTextContent('Filters in use: 1')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await within(await card('Total')).findByText('250')).toBeInTheDocument()
  })

  it('a period by name and some dates typed by hand', async () => {
    const { user } = show({ filters: [{ type: 'period', label: 'When', from: 'since', to: 'until' }], indicators: [total] })
    await within(await card('Total')).findByText('250')
    const preset = screen.getByRole('combobox', { name: 'When' })
    expect(within(preset).getAllByRole('option')).toHaveLength(13)
    fireEvent.change(screen.getByLabelText('When: from'), { target: { value: '2026-02-01' } })
    expect(await within(await card('Total')).findByText('70')).toBeInTheDocument()
    expect(preset).toHaveValue('custom')
    fireEvent.change(screen.getByLabelText('When: to'), { target: { value: '2026-01-01' } })
    expect(await screen.findByText('The start is after the end.')).toBeInTheDocument()
    expect(screen.getByLabelText('When: from')).toHaveAttribute('aria-invalid', 'true')
    await user.selectOptions(preset, 'this_year')
    expect(screen.queryByText('The start is after the end.')).toBeNull()
    expect(preset).toHaveValue('this_year')
  })

  it('typed text waits until typing stops, or for Enter; what is not a number is reported and not sent', async () => {
    const { user, fake } = show({ filters: [{ type: 'number', label: 'At least', param: 'min' }], indicators: [total] })
    await within(await card('Total')).findByText('250')
    const input = screen.getByRole('textbox', { name: 'At least' })
    const before = fake.reads.length
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fireEvent.change(input, { target: { value: '8' } })
      fireEvent.change(input, { target: { value: '80' } })
      act(() => void vi.advanceTimersByTime(TYPING_MS - 1))
      expect(fake.reads.length).toBe(before)
      // Once the delay expires it is applied; then the engine's batching of reads runs.
      act(() => void vi.advanceTimersByTime(1))
      await act(() => vi.advanceTimersByTimeAsync(1_000))
    } finally {
      vi.useRealTimers()
    }
    expect(await within(await card('Total')).findByText('180')).toBeInTheDocument()
    await user.clear(input)
    await user.type(input, '90{Enter}')
    expect(await within(await card('Total')).findByText('100')).toBeInTheDocument()
    await user.clear(input)
    await user.type(input, '9x{Enter}')
    expect(await screen.findByText('This is not a number.')).toBeInTheDocument()
    expect(await within(await card('Total')).findByText('250')).toBeInTheDocument()
  })

  it('a piece whose query does not receive the filter says so, and one that refuses to filter drops what it was showing', async () => {
    const { user, fake } = show({ filters: [region], charts: [months, bar] })
    await waitFor(async () => expect(bars(await card('By region'))).toHaveLength(3))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Region' }), await screen.findByRole('option', { name: 'North' }))
    expect(await within(await card('Months')).findByText(/Not narrowed by this filter.*Region/)).toBeInTheDocument()
    await waitFor(async () => expect(bars(await card('By region'))).toHaveLength(1))
    expect(within(await card('By region')).queryByText(/Not narrowed/)).toBeNull()
    fake.deny('field:app.sales.amount')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Region' }), 'South')
    await waitFor(async () => expect(await card('By region')).toHaveAttribute('data-withheld', 'true'))
    expect(bars(await card('By region'))).toHaveLength(0)
  })

  it('a missing query does not condemn the filter that only it receives', async () => {
    const fake = engine()
    fake.defineQuery({ id: 'app.gone', tablesRead: ['sales'], columns: [{ name: 'n', type: 'integer' }], params: [{ name: 'other', type: 'text' }], run: () => [[1]] })
    Object.assign(fake.entry('app.gone'), { definition: null, state: 'unavailable' })
    show({ filters: [{ type: 'text', label: 'Other', param: 'other' }], indicators: [total], charts: [{ ...months, query: 'app.gone' }] }, { fake })
    expect(await within(await card('Total')).findByText('250')).toBeInTheDocument()
    expect(screen.getByRole('search')).toBeInTheDocument()
    expect(screen.queryByText(/filters\.param/)).toBeNull()
  })

  it('in Spanish the decimal is written with a comma', async () => {
    const { user } = show({ filters: [{ type: 'number', label: 'Al menos', param: 'min' }], indicators: [total] }, { language: 'es' })
    await within(await card('Total')).findByText('250')
    await user.type(screen.getByRole('textbox', { name: 'Al menos' }), '80,5{Enter}')
    expect(await within(await card('Total')).findByText('100')).toBeInTheDocument()
  })

  it('a filter that appears while the report is open brings what it declares; what was chosen stays and what is removed goes', async () => {
    const fake = engine()
    const least = { type: 'number' as const, label: 'At least', param: 'min' }
    const view = (filters: NonNullable<ReportDefinition['filters']>) => (
      <EngineProvider client={client} appId={fake.appId}>
        <I18nProvider language="en" appLanguage="en" catalog={catalog}>
          <Report report={{ filters, indicators: [total] }} />
        </I18nProvider>
      </EngineProvider>
    )
    const client = fake.client('en')
    const catalog = buildCatalog()
    const { rerender } = render(view([least]))
    const user = userEvent.setup()
    await within(await card('Total')).findByText('250')
    await user.type(screen.getByRole('textbox', { name: 'At least' }), '80{Enter}')
    await within(await card('Total')).findByText('180')
    rerender(view([least, { type: 'choice', label: 'Region', param: 'region', choices: ['North', 'South'], default: 'North' }]))
    expect(await within(await card('Total')).findByText('100')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'At least' })).toHaveValue('80')
    rerender(view([least]))
    expect(await within(await card('Total')).findByText('180')).toBeInTheDocument()
    await user.clear(screen.getByRole('textbox', { name: 'At least' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled())
  })

  it('if the options query is withheld, what was chosen stops filtering', async () => {
    const fake = engine()
    const { user } = show({ filters: [region], indicators: [total] }, { fake })
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Region' }), await screen.findByRole('option', { name: 'North' }))
    expect(await within(await card('Total')).findByText('150')).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => {
      fake.entry('app.regions').granted = false
      fake.notify({ tables: ['sales'], atoms_changed: true })
    })
    expect(await screen.findByRole('group', { name: 'Region' })).toBeInTheDocument()
    expect(await within(await card('Total')).findByText('250')).toBeInTheDocument()
  })

  it.each(['reservada', 'recortada'])('with the options query %s what is declared remains and only what the person chose is dropped', async (why) => {
    const fake = engine()
    const named = { ...region, default: 'North', options: { query: 'app.named', column: 'region', label: 'label' } }
    const rows: Array<[string, string]> = [['North', 'Secret name'], ['South', 'Other name']]
    let many = false
    fake.queryMaxRows = 10
    fake.defineQuery({ id: 'app.named', tablesRead: ['sales'], columns: [{ name: 'region', type: 'text' }, { name: 'label', type: 'text' }], run: () => (many ? Array.from({ length: 11 }, (_, i): [string, string] => [`r${i}`, 'x']) : rows) })
    const { user } = show({ filters: [named], indicators: [total] }, { fake })
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Region' }), await screen.findByRole('option', { name: 'Other name' }))
    expect(await within(await card('Total')).findByText('60')).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => {
      if (why === 'reservada') fake.entry('app.named').granted = false
      else many = true
      fake.notify({ tables: ['sales'], atoms_changed: why === 'reservada' })
    })
    const group = await screen.findByRole('group', { name: 'Region' })
    expect(await within(await card('Total')).findByText('150')).toBeInTheDocument()
    expect(group).toHaveTextContent('Region: North')
    expect(group).not.toHaveTextContent(/Secret name|Other name/)
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled()
  })

  it('withheld options and a badly declared bar are reported', async () => {
    const fake = engine()
    fake.defineQuery({ id: 'app.secret', tablesRead: ['sales'], columns: [{ name: 'region', type: 'text' }], reads: ['field:app.sales.secret'], run: () => [['Hidden']] })
    fake.deny('field:app.sales.secret')
    const first = show({ filters: [{ ...region, options: { query: 'app.secret', column: 'region' } }], indicators: [total] }, { fake })
    const group = await screen.findByRole('group', { name: 'Region' })
    await waitFor(() => expect(group).toHaveAttribute('data-withheld', 'true'))
    expect(group).not.toHaveTextContent('Hidden')
    first.unmount()
    show({ filters: [{ ...region, param: 'nope' }], indicators: [total] })
    expect(await screen.findByText(/filters\.param: nope/)).toBeInTheDocument()
  })
})

describe('a source to connect', () => {
  it.each(['source_pending_connection', 'source_pending_trust'])('%s: the piece says so and lets you open Sources', async (rule) => {
    const fake = engine()
    const { FakeQueryError } = await import('../../../testing/fake-engine')
    fake.defineQuery({ id: 'app.outside', tablesRead: [], columns: [{ name: 'n', type: 'integer' }], run: () => { throw new FakeQueryError(409, 'atom_unavailable', rule, 'Not connected.', 'source:app.crm') } })
    const { user } = show({ tables: [{ query: 'app.outside', title: 'Outside', columns: ['n'] }] }, { fake })
    const el = await card('Outside')
    await user.click(await within(el).findByRole('button', { name: 'Open “Sources” in VillApps' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'sources', args: {} }]))
  })

  it('only for the owner: another person reads it without the button', async () => {
    const fake = engine()
    fake.me = { ...fake.me, group: 'sales' }
    const { FakeQueryError } = await import('../../../testing/fake-engine')
    fake.defineQuery({ id: 'app.outside', tablesRead: [], columns: [{ name: 'n', type: 'integer' }], run: () => { throw new FakeQueryError(409, 'atom_unavailable', 'source_pending_connection', 'Not connected.', 'source:app.crm') } })
    show({ tables: [{ query: 'app.outside', title: 'Outside', columns: ['n'] }] }, { fake })
    const el = await card('Outside')
    expect(await within(el).findByText('source_pending_connection')).toBeInTheDocument()
    await waitFor(() => expect(fake.requests.some((r) => r.path.endsWith('/me'))).toBe(true))
    expect(within(el).queryByRole('button', { name: /Sources/ })).toBeNull()
  })
})

describe('grouped view', () => {
  const grouped = { ...q, title: 'By zone', group_by: ['region', 'product'], open_levels: 0, columns: [{ column: 'amount', aggregate: 'sum' as const, format: 'integer' as const, band: 'money' }, { column: 'month' }], bands: [{ name: 'money', label: 'Money', color: 'teal' as const }] }
  const heads = (el: HTMLElement) => within(el).getAllByRole('rowheader').map((h) => h.textContent)

  it('subtotals, total, open and close with the keyboard, and open or close all', async () => {
    const { user } = show({ grouped: [grouped] })
    const el = await card('By zone')
    await waitFor(() => expect(heads(el)).toHaveLength(4))
    expect(heads(el).at(-1)).toContain('Grand total')
    expect(within(el).getByRole('row', { name: /Grand total/ })).toHaveTextContent('250')
    expect(within(el).getByText('Money')).toBeInTheDocument()
    const north = within(el).getByRole('button', { name: 'North' })
    expect(north).toHaveAttribute('aria-expanded', 'false')
    north.focus()
    await user.keyboard('{Enter}')
    expect(north).toHaveAttribute('aria-expanded', 'true')
    expect(heads(el)).toHaveLength(6)
    await user.keyboard(' ')
    expect(heads(el)).toHaveLength(4)
    await user.click(within(el).getByRole('button', { name: 'Expand all' }))
    expect(within(el).getAllByRole('row')).toHaveLength(2 + 3 + 5 + 5 + 1)
    await user.click(within(el).getByRole('button', { name: 'Collapse all' }))
    expect(heads(el)).toHaveLength(4)
  })

  it('the header sorts: ascending, descending and back', async () => {
    const { user } = show({ grouped: [grouped] })
    const el = await card('By zone')
    await waitFor(() => expect(heads(el)).toHaveLength(4))
    const names = () => within(el).getAllByRole('button', { expanded: false }).map((b) => b.textContent)
    const sort = within(el).getByRole('button', { name: 'amount' })
    expect(names()).toEqual(['East', 'North', 'South'])
    await user.click(sort)
    expect(names()).toEqual(['East', 'South', 'North'])
    expect(within(el).getByRole('columnheader', { name: /amount/ })).toHaveAttribute('aria-sort', 'ascending')
    await user.click(sort)
    expect(names()).toEqual(['North', 'South', 'East'])
    await user.click(sort)
    expect(names()).toEqual(['East', 'North', 'South'])
  })

  it('the limit cuts the detail and says so; an out-of-range option is named; a withheld one does not even show its header', async () => {
    const { fake } = show({ grouped: [{ ...grouped, open_levels: 2, limit: 2 }, { ...grouped, title: 'Wrong', limit: 0 }] })
    const el = await card('By zone')
    expect(await within(el).findByText(/shown: 2 of 5/)).toBeInTheDocument()
    expect(within(el).getByRole('row', { name: /Grand total/ })).toHaveTextContent('250')
    expect(await within(await card('Wrong')).findByText(/limit: 0/)).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => fake.deny('field:app.sales.amount', { notify: true }))
    await waitFor(() => expect(el).toHaveAttribute('data-withheld', 'true'))
    expect(within(el).queryByRole('table')).toBeNull()
    expect(el).not.toHaveTextContent('250')
  })
})

describe('table and highlight', () => {
  it('columns, format, order, limit and highlighting by cell and by row', async () => {
    show({
      currency: 'EUR',
      labels: { amount: 'Amount' },
      tables: [{ ...q, title: 'Sales', columns: ['region', { column: 'amount', format: 'currency' }], order: '-amount', limit: 4, note: 'Ask for more.', highlight: [{ column: 'region', equals: 'East', row: true, tone: 'warn' }, { column: 'amount', greater_than: 90, tone: 'good', note: 'top' }] }],
    })
    const el = await card('Sales')
    const rows = await within(el).findAllByRole('row')
    expect(rows.map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent))).toEqual([
      ['region', 'Amount'],
      ['North', '€100.00 · top'],
      ['South', '€80.00'],
      ['North', '€50.00'],
      ['East · highlighted', '€40.00'],
    ])
    expect(rows[4]).toHaveAttribute('data-highlight', 'warn')
    expect(within(el).getByRole('columnheader', { name: 'Amount' })).toHaveAttribute('aria-sort', 'descending')
    expect(rows[1]!.querySelectorAll('td')[1]).toHaveClass('align-end')
    expect(within(el).getByText('First rows: 4 of 5.')).toBeInTheDocument()
    expect(within(el).getByText('Ask for more.')).toBeInTheDocument()
  })

  it('a withheld table says so and shows no values; a column that does not exist is named', async () => {
    const fake = engine()
    fake.deny('field:app.sales.amount')
    show({ tables: [{ ...q, title: 'Sales', columns: ['region'] }, { query: 'app.regions', title: 'Wrong', columns: ['nope'] }] }, { fake })
    await waitFor(async () => expect(await card('Sales')).toHaveAttribute('data-withheld', 'true'))
    // It may be the AI or the viewer's group: neither is blamed.
    expect(await card('Sales')).not.toHaveTextContent(/AI/)
    expect(await card('Sales')).not.toHaveTextContent('North')
    expect(await within(await card('Wrong')).findByText(/nope/)).toBeInTheDocument()
  })

  it('in a chart: tone, value and note next to the mark, and in words below', async () => {
    show({ charts: [{ ...bar, highlight: [{ equals: 'South', note: 'falling' }] }, { ...bar, title: 'Radar', type: 'radar', highlight: [{ equals: 'South' }] }] })
    const el = await card('By region')
    expect(await within(el).findByText('60 · falling')).toBeInTheDocument()
    const marked = el.querySelectorAll('[data-highlight]')
    expect(marked).toHaveLength(1)
    expect(marked[0]).toHaveAttribute('fill', 'var(--chart-bad)')
    expect(within(el).getByText('Highlighted: South · falling')).toBeInTheDocument()
    expect(await within(await card('Radar')).findByText(/highlight \(radar\)/)).toBeInTheDocument()
  })
})

describe('zoom', () => {
  it('with buttons: zoom in, pan and show all', async () => {
    const { user } = show({ charts: [months] })
    const el = await card('Months')
    const zoom = await within(el).findByRole('group', { name: 'Zoom' })
    await user.click(within(zoom).getByRole('button', { name: 'Zoom in' }))
    expect(bars(el)).toHaveLength(10)
    expect(within(zoom).getByRole('status')).toHaveTextContent('Showing 4–8 of 10')
    await user.click(within(zoom).getByRole('button', { name: 'Next part' }))
    expect(within(zoom).getByRole('status')).toHaveTextContent('Showing 6–10 of 10')
    // A click on a zoomed-in mark opens the rows of its category, not those of its position.
    await user.click(bars(el)[0]!)
    expect(await within(el).findByRole('region', { name: 'Rows behind F' })).toBeInTheDocument()
    await user.click(within(zoom).getByRole('button', { name: 'Show all' }))
    expect(bars(el)).toHaveLength(20)
  })

  it('dragging over the drawing, without opening the detail; a click does open it, and Ctrl plus the wheel zooms', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 640, height: 300 } as DOMRect)
    show({ charts: [months] })
    const el = await card('Months')
    const svg = await within(el).findByRole('group', { name: 'Months' })
    const mark = bars(el)[0]!
    const pointer = (type: string, x: number, buttons = type === 'pointerup' ? 0 : 1) => fireEvent(mark, new MouseEvent(type, { bubbles: true, clientX: x, clientY: 100, button: 0, buttons }))
    // The button was released outside the drawing: coming back with no button pressed starts nothing.
    pointer('pointerdown', 70)
    pointer('pointermove', 300, 0)
    expect(el.querySelector('.chart-brush')).toBeNull()
    pointer('pointermove', 300)
    expect(el.querySelector('.chart-brush')).toBeNull()
    pointer('pointerdown', 70)
    pointer('pointermove', 300)
    expect(el.querySelector('.chart-brush')).not.toBeNull()
    pointer('pointerup', 300)
    fireEvent.click(mark)
    expect(el.querySelector('.chart-brush')).toBeNull()
    expect(within(el).queryByRole('region', { name: /Rows behind/ })).toBeNull()
    expect(bars(el).length).toBeLessThan(20)
    const after = bars(el).length
    fireEvent.wheel(svg, { deltaY: -10, clientX: 300, clientY: 100 })
    expect(bars(el)).toHaveLength(after)
    fireEvent.wheel(svg, { deltaY: -10, ctrlKey: true, clientX: 300, clientY: 100 })
    expect(bars(el).length).toBeLessThan(after)
    pointer('pointerdown', 70)
    pointer('pointerup', 70)
    fireEvent.click(bars(el)[0]!)
    expect(await within(el).findByRole('region', { name: /Rows behind/ })).toBeInTheDocument()
  })

  it('scatter zooms both axes', async () => {
    const { user } = show({ charts: [{ query: 'app.months', type: 'scatter', title: 'Dots', x: 'a', series: [{ y: 'b' }] }] })
    const el = await card('Dots')
    await waitFor(() => expect(el.querySelectorAll('circle')).toHaveLength(10))
    await user.click(within(el).getByRole('button', { name: 'Zoom in' }))
    expect(el.querySelectorAll('circle').length).toBeLessThan(10)
    await user.click(within(el).getByRole('button', { name: 'Show all' }))
    expect(el.querySelectorAll('circle')).toHaveLength(10)
  })

  it.each(['line', 'area', 'horizontal_bar', 'pareto', 'waterfall', 'goal'] as const)('%s too', async (type) => {
    const extra = { waterfall: { steps: 'ABCDEFGHIJ'.split('') }, goal: { goal: { column: 'b', aggregate: 'max' } } }[type as string] ?? {}
    const { user } = show({ charts: [{ query: 'app.months', type, title: 'Months', x: 'm', series: [{ y: 'a' }], ...extra } as never] })
    const el = await card('Months')
    await user.click(await within(el).findByRole('button', { name: 'Zoom in' }))
    expect(within(el).getByText('Showing 4–8 of 10')).toBeInTheDocument()
    expect(within(el).queryByRole('alert')).toBeNull()
  })
})

describe('legend', () => {
  it('turns a series off and on with the keyboard, and says when none is left', async () => {
    const { user } = show({ charts: [months] })
    const el = await card('Months')
    const alpha = await within(el).findByRole('button', { name: 'Alpha', pressed: true })
    alpha.focus()
    await user.keyboard('{Enter}')
    expect(alpha).toHaveAttribute('aria-pressed', 'false')
    expect(bars(el)).toHaveLength(10)
    await user.click(within(el).getByRole('button', { name: 'Beta' }))
    expect(within(el).getByText(/Every series is hidden/)).toBeInTheDocument()
    await user.click(alpha)
    expect(bars(el)).toHaveLength(10)
  })

  it('if the filter leaves only the turned-off slice, the legend stays there to bring it back', async () => {
    const { user } = show({ filters: [{ type: 'choice', label: 'Region', param: 'region', choices: ['North'] }], charts: [{ ...bar, type: 'donut', title: 'Donut', series: [{ y: 'amount' }] }] })
    const el = await card('Donut')
    await user.click(await within(el).findByRole('button', { name: 'North' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Region' }), 'North')
    await waitFor(() => expect(within(el).getByText(/Every series is hidden/)).toBeInTheDocument())
    await user.click(within(el).getByRole('button', { name: 'North' }))
    expect(el).toHaveTextContent('North: 150 (100%)')
  })

  it('in the pie the percentages are of what is visible; at 100 % it is read-only', async () => {
    const { user } = show({ charts: [{ ...bar, type: 'pie', title: 'Pie', series: [{ y: 'amount' }] }, { ...months, title: 'Percent', stack: 'percent' }] })
    const pie = await card('Pie')
    await waitFor(() => expect(pie).toHaveTextContent('North: 150 (60%)'))
    await user.click(within(pie).getByRole('button', { name: 'South' }))
    expect(pie).toHaveTextContent('North: 150 (78.9%)')
    const pct = await card('Percent')
    expect(within(pct).queryByRole('button', { name: 'Alpha' })).toBeNull()
    expect(within(pct).getByRole('list', { name: 'Legend' })).toHaveTextContent('Alpha')
  })

  it.each(['radar', 'funnel', 'pareto', 'goal', 'scatter'] as const)('%s too', async (type) => {
    const series = type === 'radar' || type === 'scatter' ? [{ y: 'a' }, { y: 'b' }] : [{ y: 'a' }]
    const { user } = show({ charts: [{ query: 'app.months', type, title: 'Chart', x: type === 'scatter' ? 'a' : 'm', series, ...(type === 'goal' ? { goal: { column: 'b', aggregate: 'max' } } : {}) } as never] })
    const el = await card('Chart')
    const item = within(await within(el).findByRole('list', { name: 'Legend' })).getAllByRole('button')[0]!
    const count = () => el.querySelectorAll('svg rect, svg path, svg circle, svg polygon').length
    const before = count()
    await user.click(item)
    expect(item).toHaveAttribute('aria-pressed', 'false')
    expect(count()).toBeLessThan(before)
  })
})

describe('keyboard, language and action slots', () => {
  it('a chart is a single Tab stop and the arrow keys go from mark to mark', async () => {
    const { user } = show({ charts: [bar] })
    const el = await card('By region')
    await waitFor(() => expect(bars(el)).toHaveLength(3))
    expect([...bars(el)].map((b) => b.getAttribute('tabindex'))).toEqual(['0', '-1', '-1'])
    act(() => (bars(el)[0] as SVGElement).focus())
    await user.keyboard('{ArrowRight}')
    expect(bars(el)[1]).toHaveFocus()
    await user.keyboard('{End}{Enter}')
    expect(await within(el).findByRole('region', { name: 'Rows behind South' })).toBeInTheDocument()
    expect([...bars(el)].map((b) => b.getAttribute('tabindex'))).toEqual(['-1', '-1', '0'])
  })

  it('in Arabic the report runs right to left', async () => {
    const { container } = show({ charts: [months] }, { language: 'ar' })
    expect(container.querySelector('.report')).toHaveAttribute('dir', 'rtl')
    expect(await screen.findByRole('group', { name: 'التكبير والتصغير' })).toBeInTheDocument()
  })

  it('gives each piece its slot with its query, its parameters, its state and the drawing, and the report its own', async () => {
    const pieces = new Map<string, PieceContext>()
    let context: ReportActionContext | null = null
    const fake = engine()
    const { user } = show(
      { filters: [{ type: 'choice', label: 'Region', param: 'region', choices: ['North', 'South'] }], indicators: [total], charts: [bar], tables: [{ ...q, title: 'Rows', columns: ['region'] }], grouped: [{ ...q, title: 'Groups', group_by: ['region'], columns: [{ column: 'amount', aggregate: 'sum' }] }] },
      {
        fake,
        title: 'Sales',
        actions: (c) => {
          context = c
          return <button>Export all</button>
        },
        pieceActions: (c) => {
          pieces.set(c.title, c)
          return <button>{`Export ${c.title}`}</button>
        },
      },
    )
    for (const name of ['Export all', 'Export By region', 'Export Rows', 'Export Groups']) expect(await screen.findByRole('button', { name })).toBeInTheDocument()
    await waitFor(() => expect(pieces.get('By region')!.svg).toBeInstanceOf(SVGSVGElement))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Region' }), 'North')
    await waitFor(() => expect(pieces.get('Rows')).toMatchObject({ kind: 'table', index: 0, query: 'app.sales', params: { region: 'North' }, status: 'ready', svg: null }))
    expect(context!.pieces.map((p) => [p.kind, p.title, p.params])).toEqual([
      ['indicator', 'Total', { region: 'North' }],
      ['chart', 'By region', { region: 'North' }],
      ['table', 'Rows', { region: 'North' }],
      ['grouped', 'Groups', { region: 'North' }],
    ])
    expect(context!.pieces.map((p) => p.status)).toEqual(['ready', 'ready', 'ready', 'ready'])
    act(() => fake.deny('field:app.sales.amount', { notify: true }))
    await waitFor(() => expect(pieces.get('By region')).toMatchObject({ status: 'withheld', svg: null }))
    await waitFor(() => expect(context!.pieces.map((p) => p.status)).toEqual(['withheld', 'withheld', 'withheld', 'withheld']))
  })

  it('marks itself as a base piece, also inside a custom view, and hands what the slots draw back to the view', async () => {
    // The AI's window takes `--villapps-compact` only on the base's own controls: the nearest of `data-base-piece` and
    // `data-own-view` says whose a control is.
    const { container } = show(
      { charts: [months], grouped: [{ ...q, title: 'Groups', group_by: ['region'], columns: [{ column: 'amount', aggregate: 'sum' }] }] },
      { title: 'Sales', actions: () => <button>Mine all</button>, pieceActions: (c) => <button>{`Mine ${c.title}`}</button> },
    )
    const owner = (el: Element) => el.closest('[data-own-view], [data-base-piece]')
    const report = container.querySelector('.report')!
    expect(report).toHaveAttribute('data-base-piece')
    const legend = await within(await card('Months')).findByRole('button', { name: 'Alpha' })
    expect(legend).toHaveClass('chart-legend-toggle')
    expect(owner(legend)).toBe(report)
    const groups = await card('Groups')
    await waitFor(() => expect(groups.querySelector('button.sort')).not.toBeNull())
    expect(owner(groups.querySelector('button.sort')!)).toBe(report)
    for (const name of ['Mine all', 'Mine Months', 'Mine Groups']) {
      const mine = await screen.findByRole('button', { name })
      expect(owner(mine), name).toHaveAttribute('data-own-view')
    }
  })

  it('with nothing in a slot, it adds no empty wrapper', async () => {
    const { container } = show({ charts: [months] }, { title: 'Sales', actions: () => null, pieceActions: () => null })
    await card('Months')
    expect(container.querySelector('[data-own-view]')).toBeNull()
    expect(container.querySelector('.report-actions, .piece-actions')).toBeNull()
  })
})
