import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { EngineProvider } from '../engine/EngineContext'
import { buildCatalog } from '../i18n/catalog'
import { I18nProvider } from '../i18n/I18n'
import { makeFormatter } from './format'
import { Report } from './Report'
import type { ChartDeclaration, ReportDefinition } from './types'

// The report's `values`: the visible name of each stored value. Only what is written changes: what is declared (filters,
// `highlight`, `steps`, `colors`, the sort order) keeps comparing the stored value.

const COLUMNS = [
  { name: 'priority', type: 'text' },
  { name: 'region', type: 'text' },
  { name: 'next', type: 'text' },
  { name: 'level', type: 'integer' },
  { name: 'active', type: 'boolean' },
  { name: 'month', type: 'date' },
  { name: 'amount', type: 'decimal' },
  { name: 'target', type: 'decimal' },
  { name: 'start', type: 'date' },
  { name: 'finish', type: 'date' },
] as const

type Ticket = [string | null, string, string, number, boolean, string, string, string, string, string]
const ROWS: Ticket[] = [
  ['urgente_alta', 'North', 'cierre', 1, true, '2026-01-15', '100.00', '150.00', '2026-01-01', '2026-01-10'],
  ['urgente_alta', 'South', 'cierre', 2, false, '2026-02-10', '50.00', '150.00', '2026-01-05', '2026-01-20'],
  ['baja', 'North', 'urgente_alta', 1, true, '2026-01-20', '30.00', '40.00', '2026-01-08', '2026-01-12'],
  ['media', 'South', 'cierre', 3, false, '2026-03-05', '20.00', '40.00', '2026-02-01', '2026-02-09'],
  [null, 'East', 'cierre', 2, true, '2026-02-28', '5.00', '10.00', '2026-02-03', '2026-02-09'],
]

/** The `priority` parameter of each read of `app.tickets`, as it reached the engine. */
const sent: Array<unknown> = []

function engine() {
  sent.length = 0
  const fake = new FakeEngine()
  fake.minRefetchMs = 20
  fake.defineQuery({
    id: 'app.tickets',
    tablesRead: ['tickets'],
    columns: COLUMNS.map((c) => ({ ...c })),
    params: [{ name: 'priority', type: 'text' }],
    run: (p) => {
      sent.push(p.priority ?? null)
      return ROWS.filter((r) => !p.priority || r[0] === p.priority)
    },
  })
  fake.defineQuery({ id: 'app.priorities', tablesRead: ['tickets'], columns: [{ name: 'priority', type: 'text' }], run: () => [['urgente_alta'], ['media'], ['baja']] })
  fake.defineQuery({ id: 'app.in_use', tablesRead: ['tickets'], columns: [{ name: 'priority', type: 'text' }], run: () => [['media']] })
  return fake
}

function show(report: ReportDefinition, language = 'en', fake = engine()) {
  render(
    <EngineProvider client={fake.client(language)} appId={fake.appId}>
      <I18nProvider language={language} appLanguage="en" catalog={buildCatalog()}>
        <Report report={report} />
      </I18nProvider>
    </EngineProvider>,
  )
  return { fake, user: userEvent.setup() }
}

const card = (name: string) => screen.findByRole('article', { name })
const q = { query: 'app.tickets' }
const amount = { y: 'amount', name: 'Amount' }
const VALUES: ReportDefinition['values'] = {
  priority: { urgente_alta: { en: 'Urgent', es: 'Urgente' }, baja: { en: 'Very low', es: 'Muy baja' } },
  next: { cierre: { en: 'Closing', es: 'Cierre' } },
}
/** The first word of each bar's tooltip text, in the order they are drawn. */
const barNames = (el: HTMLElement) => [...el.querySelectorAll('rect[data-index]')].map((r) => r.textContent!.split(' · ')[0])

/** Each base chart that writes a `priority` value, in each place where it can use it. */
const CHARTS: ChartDeclaration[] = [
  { ...q, type: 'bar', title: 'Bar', x: 'priority', series: [amount], highlight: [{ equals: 'urgente_alta', note: 'watch' }] },
  { ...q, type: 'horizontal_bar', title: 'Horizontal', x: 'priority', series: [amount] },
  { ...q, type: 'line', title: 'Line', x: 'priority', series: [amount] },
  { ...q, type: 'area', title: 'Area', x: 'priority', stack: 'percent', series: [amount, { y: 'target' }] },
  { ...q, type: 'combo', title: 'Combo', x: 'priority', series: [{ ...amount, shape: 'bar', axis: 'left' }, { y: 'target', shape: 'line', axis: 'right' }] },
  { ...q, type: 'pie', title: 'Pie', x: 'priority', series: [amount] },
  { ...q, type: 'donut', title: 'Donut', x: 'priority', series: [amount] },
  { ...q, type: 'radar', title: 'Radar', x: 'priority', series: [amount] },
  { ...q, type: 'heatmap', title: 'Heatmap', x: 'region', y2: 'priority', series: [amount] },
  { ...q, type: 'funnel', title: 'Funnel', x: 'priority', series: [amount] },
  { ...q, type: 'gantt', title: 'Gantt', x: 'priority', from: 'start', to: 'finish', lane: 'priority', category: 'priority', colors: [{ value: 'urgente_alta', color: 'amber' }] },
  { ...q, type: 'treemap', title: 'Treemap', x: 'priority', levels: ['region'], series: [amount] },
  { ...q, type: 'sankey', title: 'Sankey', source: 'priority', target: 'next', series: [amount] },
  { ...q, type: 'waterfall', title: 'Waterfall', x: 'priority', steps: ['urgente_alta', 'missing_step', { total: 'Total' }], series: [amount] },
  { ...q, type: 'pareto', title: 'Pareto', x: 'priority', series: [amount] },
  { ...q, type: 'goal', title: 'Goal', x: 'priority', series: [amount], goal: { column: 'target', aggregate: 'max' } },
  { ...q, type: 'box', title: 'Box', x: 'priority', series: [amount] },
]

describe('values · charts write the name of each value', () => {
  it('on axis, legend, tooltip and notes, in the person\'s language; the code does not appear', async () => {
    const { user } = show({ values: VALUES, charts: [...CHARTS, { ...q, type: 'treemap', title: 'Levels', x: 'region', levels: ['priority'], series: [amount] }] }, 'es')
    // In the treemap, the inner level is seen on going down into a branch.
    const levels = await card('Levels')
    await waitFor(() => expect(levels.textContent).toContain('North'))
    await user.click([...levels.querySelectorAll('rect')].find((r) => r.textContent!.startsWith('North:'))!)
    for (const chart of [...CHARTS, { title: 'Levels' }]) {
      const el = await card(String(chart.title))
      await waitFor(() => expect(el.textContent).toContain('Urgente'))
      expect(within(el).queryByRole('alert')).toBeNull()
    }
    expect(document.body.textContent).not.toContain('urgente_alta')
    expect(document.body.textContent).not.toContain('cierre')
    // The note of what is highlighted, the waterfall's empty step and the sankey node that is both `target` and `source`.
    expect(within(await card('Bar')).getByText('Resaltado: Urgente · watch')).toBeInTheDocument()
    expect((await card('Waterfall')).textContent).toContain('missing_step')
    const sankey = await card('Sankey')
    expect(sankey.textContent).toContain('Muy baja → Urgente')
    expect(sankey.textContent).toContain('Urgente → Cierre')
    // The pie's legend and the gantt's category legend.
    expect(within(await card('Pie')).getByRole('button', { name: /Urgente/ })).toBeInTheDocument()
    expect(within(await card('Gantt')).getByRole('list', { name: 'Leyenda' })).toHaveTextContent('Urgente')
  })
})

describe('values · table, grouped view and detail', () => {
  it('the cells, the group label and its rows, and the detail title and cells show the name', async () => {
    const { user } = show({
      values: VALUES,
      charts: [{ ...q, type: 'bar', title: 'Bar', x: 'priority', series: [amount] }],
      tables: [{ ...q, title: 'Rows', columns: ['priority', 'region', { column: 'amount', format: 'currency' }] }],
      grouped: [{ ...q, title: 'Grouped', group_by: ['region', 'priority'], open_levels: 2, columns: [{ column: 'priority' }, { column: 'amount', aggregate: 'sum' }] }],
    })
    const table = await card('Rows')
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(6))
    expect(within(table).getAllByRole('row').map((r) => r.firstElementChild!.textContent)).toEqual(['priority', 'Urgent', 'Urgent', 'Very low', 'media', ''])
    const grouped = await card('Grouped')
    await waitFor(() => expect(within(grouped).getAllByRole('row', { name: /Urgent/ }).length).toBeGreaterThan(0))
    expect(grouped.textContent).not.toContain('urgente_alta')
    expect(grouped.textContent).toContain('Very low')
    const bar = await card('Bar')
    await waitFor(() => expect(barNames(bar)).toContain('Urgent'))
    await user.click([...bar.querySelectorAll('rect[data-index]')].find((r) => r.textContent!.startsWith('Urgent ·'))!)
    const detail = await within(bar).findByRole('region', { name: 'Rows behind Urgent' })
    expect(detail).toHaveTextContent('Rows: 2')
    expect(within(detail).getAllByRole('row').slice(1).map((r) => r.firstElementChild!.textContent)).toEqual(['Urgent', 'Urgent'])
    expect(detail.textContent).toContain('Closing')
    expect(document.body.textContent).not.toContain('urgente_alta')
  })
})

describe('values · a filter with options read from a query', () => {
  it('offers the name, sends the stored value and the printed header shows the name', async () => {
    const { user } = show({
      values: VALUES,
      filters: [{ type: 'choice', label: 'Priority', param: 'priority', options: { query: 'app.priorities', column: 'priority' } }],
      indicators: [{ ...q, label: 'Total', column: 'amount', aggregate: 'sum' }],
    })
    const select = await screen.findByRole('combobox', { name: 'Priority' })
    // In the order of the stored value (`baja`, `media`, `urgente_alta`), not of the name.
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'Very low', 'media', 'Urgent']))
    await user.selectOptions(select, 'Urgent')
    expect(await within(await card('Total')).findByText('150')).toBeInTheDocument()
    expect(sent).toContain('urgente_alta')
    expect(sent).not.toContain('Urgent')
    await waitFor(() => expect(document.querySelector('.report-print')!.textContent).toContain('Priority: Urgent'))
  })
})

describe('values · the filter shows the name even without its options in view', () => {
  const filter = { type: 'choice' as const, label: 'Priority', param: 'priority', default: 'urgente_alta' }

  it('with the options query withheld, what is declared is shown by its name', async () => {
    const fake = engine()
    fake.entry('app.priorities').granted = false
    show({ values: VALUES, filters: [{ ...filter, options: { query: 'app.priorities', column: 'priority' } }] }, 'en', fake)
    expect(await screen.findByRole('group', { name: 'Priority' })).toHaveTextContent('Priority: Urgent')
    await waitFor(() => expect(document.querySelector('.report-print')!.textContent).toContain('Priority: Urgent'))
    expect(document.body.textContent).not.toContain('urgente_alta')
  })

  it('a chosen option that the query no longer returns stays in view with its name', async () => {
    show({ values: VALUES, filters: [{ ...filter, options: { query: 'app.in_use', column: 'priority' } }] })
    const select = await screen.findByRole('combobox', { name: 'Priority' })
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'media', 'Urgent']))
    expect(select).toHaveValue('urgente_alta')
    await waitFor(() => expect(document.querySelector('.report-print')!.textContent).toContain('Priority: Urgent'))
  })
})

describe('values · each column gives its own name', () => {
  it('gantt with distinct x, lane and category, and heatmap with distinct x and y2', async () => {
    show({
      values: { ...VALUES, region: { North: 'Norte', South: 'Sur', East: 'Este' } },
      charts: [
        { ...q, type: 'gantt', title: 'Gantt', x: 'region', from: 'start', to: 'finish', lane: 'next', category: 'priority' },
        { ...q, type: 'heatmap', title: 'Heatmap', x: 'next', y2: 'priority', series: [amount] },
      ],
    })
    const gantt = await card('Gantt')
    await waitFor(() => expect(gantt.textContent).toContain('Closing · Norte'))
    // `urgente_alta` as a value of `next`, which does not name it: the lane does not take the name from another column.
    expect(gantt.textContent).toContain('urgente_alta · Norte')
    expect(within(gantt).getByRole('list', { name: 'Legend' })).toHaveTextContent('Urgent')
    const heatmap = await card('Heatmap')
    await waitFor(() => expect(heatmap.textContent).toContain('Closing · Urgent'))
    // Same on the x axis: `urgente_alta` as a value of `next` comes out as is, and `baja` of `y2` with its name.
    expect(heatmap.textContent).toContain('urgente_alta · Very low')
    expect(document.body.textContent).not.toMatch(/cierre|North/)
  })
})

describe('values · what is not named is written as is', () => {
  it('an unnamed value, a column without values and the no-value group come out as is', async () => {
    show({ values: VALUES, charts: [{ ...q, type: 'bar', title: 'Bar', x: 'priority', series: [amount] }, { ...q, type: 'bar', title: 'Regions', x: 'region', series: [amount] }] })
    await waitFor(async () => expect(barNames(await card('Bar'))).toEqual(['Very low', 'media', 'Urgent', 'No value']))
    expect(barNames(await card('Regions'))).toEqual(['East', 'North', 'South'])
  })

  it('a report without values writes the stored value', async () => {
    show({ charts: [{ ...q, type: 'bar', title: 'Bar', x: 'priority', series: [amount] }] })
    await waitFor(async () => expect(barNames(await card('Bar'))).toEqual(['baja', 'media', 'urgente_alta', 'No value']))
  })
})

describe('values · what is declared keeps comparing the stored value', () => {
  it('highlight, an indicator\'s filter, steps, colors, the click and the sort order', async () => {
    const report: ReportDefinition = {
      indicators: [{ ...q, label: 'Urgent total', column: 'amount', aggregate: 'sum', filter: { column: 'priority', equals: 'urgente_alta' } }],
      charts: [
        { ...q, type: 'bar', title: 'Bar', x: 'priority', series: [amount], highlight: [{ equals: 'urgente_alta' }] },
        { ...q, type: 'waterfall', title: 'Waterfall', x: 'priority', steps: ['urgente_alta', 'baja', { total: 'Total' }], series: [amount] },
        { ...q, type: 'gantt', title: 'Gantt', x: 'region', from: 'start', to: 'finish', category: 'priority', colors: [{ value: 'urgente_alta', color: 'amber' }] },
      ],
      grouped: [{ ...q, title: 'Grouped', group_by: ['priority'], detail: false, columns: [{ column: 'amount', aggregate: 'sum' }] }],
    }
    const order = async () => {
      const bar = await card('Bar')
      const names = barNames(bar)
      const marked = [...bar.querySelectorAll('rect[data-highlight]')].map((r) => r.textContent!.split(' · ')[0])
      const waterfall = (await card('Waterfall')).textContent
      const amber = [...(await card('Gantt')).querySelectorAll('rect[fill="var(--chart-3)"]')].length
      const groups = within(await card('Grouped')).getAllByRole('row').slice(1, -1).map((r) => r.firstElementChild!.textContent!.trim())
      return { names, marked, waterfall, amber, groups }
    }
    show(report)
    expect(await within(await card('Urgent total')).findByText('150')).toBeInTheDocument()
    await waitFor(async () => expect(barNames(await card('Bar'))).toHaveLength(4))
    const before = await order()
    expect(before.names).toEqual(['baja', 'media', 'urgente_alta', 'No value'])
    expect(before.marked).toEqual(['urgente_alta'])
    expect(before.waterfall).toContain('urgente_alta: 150')
    expect(before.amber).toBe(2)
    document.body.innerHTML = ''

    const { user } = show({ ...report, values: VALUES })
    expect(await within(await card('Urgent total')).findByText('150')).toBeInTheDocument()
    await waitFor(async () => expect(barNames(await card('Bar'))).toHaveLength(4))
    const after = await order()
    expect(after.names).toEqual(['Very low', 'media', 'Urgent', 'No value'])
    expect(after.marked).toEqual(['Urgent'])
    expect(after.waterfall).toContain('Urgent: 150')
    expect(after.waterfall).toContain('Very low: 30')
    expect(after.amber).toBe(before.amber)
    const label = (g: string) => g.split(' (')[0] ?? g
    expect(after.groups.map(label)).toEqual(before.groups.map(label).map((g) => ({ baja: 'Very low', urgente_alta: 'Urgent' })[g] ?? g))
    expect(after.groups.map(label)).toEqual(['Very low', 'media', 'Urgent', 'No value'])
    const bar = await card('Bar')
    await user.click([...bar.querySelectorAll('rect[data-index]')].find((r) => r.textContent!.startsWith('Urgent ·'))!)
    expect(await within(bar).findByRole('region', { name: 'Rows behind Urgent' })).toHaveTextContent('Rows: 2')
  })
})

describe('values · the value is compared as text', () => {
  it('names a number and a boolean; with granularity the label is the date', async () => {
    show({
      values: { level: { 1: 'One', 2: { en: 'Two', es: 'Dos' } }, active: { true: 'Active' }, month: { '2026-01-01': 'Not a date name' } },
      charts: [{ ...q, type: 'bar', title: 'Months', x: 'month', granularity: 'month', series: [amount] }, { ...q, type: 'bar', title: 'Levels', x: 'level', series: [amount] }],
      tables: [{ ...q, title: 'Rows', columns: ['level', 'active'] }],
    })
    const table = await card('Rows')
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(6))
    expect(within(table).getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(['OneActive', 'TwoNo', 'OneActive', '3No', 'TwoActive'])
    await waitFor(async () => expect(barNames(await card('Levels'))).toEqual(['One', 'Two', '3']))
    await waitFor(async () => expect(barNames(await card('Months'))).toEqual(['Jan 2026', 'Feb 2026', 'Mar 2026']))
  })
})

describe('values · the signature toward custom charts', () => {
  const format = makeFormatter({
    language: 'en', timeZone: 'UTC', today: '2026-12-02', text: (v) => (typeof v === 'string' ? v : v ? (v as Record<string, string>).en ?? '' : ''),
    noValue: 'No value', nonNumeric: 'Not a number', yes: 'Yes', no: 'No',
    values: { priority: { urgente_alta: 'Urgent', 1: 'One', true: 'On', constructor: 'Built' }, when: { '2026-01-01': 'X' } },
  })

  it('without the column it writes the key as is; with it, the name; what it does not name, as is', () => {
    expect(format.key('urgente_alta')).toBe('urgente_alta')
    expect(format.cell('urgente_alta', 'text')).toBe('urgente_alta')
    expect(format.cell(true, 'boolean')).toBe('Yes')
    expect(format.key('urgente_alta', undefined, 'priority')).toBe('Urgent')
    expect(format.cell('urgente_alta', 'text', 'priority')).toBe('Urgent')
    expect(format.cell(1, 'integer', 'priority')).toBe('One')
    expect(format.cell(true, 'boolean', 'priority')).toBe('On')
    expect(format.cell(false, 'boolean', 'priority')).toBe('No')
    expect(format.key(null, undefined, 'priority')).toBe('No value')
    expect(format.cell(null, 'text', 'priority')).toBe('')
    expect(format.key('media', undefined, 'priority')).toBe('media')
    expect(format.key('urgente_alta', undefined, 'region')).toBe('urgente_alta')
    expect(format.key('2026-01-01', 'month', 'when')).toBe('Jan 2026')
    expect(format.name('priority', 'urgente_alta')).toBe('Urgent')
    expect(format.name('priority', 'media')).toBeUndefined()
    expect(format.name('priority', { a: 1 })).toBeUndefined()
    // Only the map's own entries: what is inherited from `Object` is not a name.
    expect(format.name('priority', 'toString')).toBeUndefined()
    expect(format.name('toString', 'x')).toBeUndefined()
    expect(format.name('priority', 'constructor')).toBe('Built')
  })
})
