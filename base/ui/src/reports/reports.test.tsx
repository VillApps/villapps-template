import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { atomEntry } from '../../../testing/fixtures'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { BASE_CHART_TYPES, type ChartDeclaration, type ReportDefinition } from './types'

// A report end to end, against the fake engine: the screen brings its `report.ts` (here, a fake one) and the base draws
// it; each piece reads its query and keeps itself up to date. The 21 base types draw the rows of their query, what is
// denied is withheld, and a custom type in the app's folder is found by being there.

const current: { report: ReportDefinition } = { report: {} }
// How many times the custom type `app.stars` was painted.
const painted = vi.hoisted(() => ({ stars: 0 }))

vi.mock('./sources', async (importOriginal) => {
  const real = await importOriginal<typeof import('./sources')>()
  const { createElement } = await import('react')
  return {
    chartLoaders: {
      ...real.chartLoaders,
      // A custom type, as if it were in `app/charts/stars/Chart.tsx`: nothing in the base names it.
      '/somewhere/app/charts/stars/Chart.tsx': async () => ({
        default: ({ rows }: { rows: unknown[] }) => {
          painted.stars += 1
          return createElement('p', null, `stars over ${rows.length} rows`)
        },
      }),
      // Broken custom types: one that throws when drawing and another without `export default`.
      '/somewhere/app/charts/broken/Chart.tsx': async () => ({
        default: () => {
          throw new Error('broken on purpose')
        },
      }),
      '/somewhere/app/charts/nodefault/Chart.tsx': async () => ({ Chart: () => null }),
      // A folder whose name breaks the rule (hyphen and uppercase): it is not a type.
      '/somewhere/app/charts/Risk-Dots/Chart.tsx': async () => ({ default: () => null }),
    },
    // The report view is loaded once per test file; the `default` is read when drawing, so each test brings its own.
    reportLoaders: {
      '/somewhere/app/screens/sales/report.ts': async () => ({
        get default() {
          return current.report
        },
      }),
    },
  }
})

const COLUMNS = [
  { name: 'region', type: 'text' },
  { name: 'product', type: 'text' },
  { name: 'month', type: 'date' },
  { name: 'amount', type: 'decimal' },
  { name: 'target', type: 'decimal' },
  { name: 'days', type: 'integer' },
  { name: 'start', type: 'date' },
  { name: 'finish', type: 'date' },
  { name: 'lane', type: 'text' },
  { name: 'stage', type: 'text' },
  { name: 'next', type: 'text' },
] as const

const ROWS = [
  ['North', 'A', '2026-01-15', '100.00', '150.00', 3, '2026-01-01', '2026-01-10', 'L1', 'Web', 'Lead'],
  ['North', 'B', '2026-02-10', '50.00', '150.00', 5, '2026-01-05', '2026-01-20', 'L1', 'Web', 'Lead'],
  ['South', 'A', '2026-01-20', '80.00', '100.00', 4, '2026-01-08', '2026-01-12', 'L2', 'Store', 'Lead'],
  ['South', 'C', '2026-03-05', '-20.00', '100.00', 12, '2026-02-01', null, 'L2', 'Lead', 'Sale'],
  ['East', 'B', '2026-02-28', '40.00', '50.00', 2, '2026-02-03', '2026-02-09', 'L3', 'Lead', 'Sale'],
]

const q = { query: 'app.sales' }
const amount = { y: 'amount', name: 'Amount' }

/** One declaration per type, as the guide asks for them, and a text that only appears if it drew the query's rows. */
const BY_TYPE: Record<(typeof BASE_CHART_TYPES)[number], { chart: ChartDeclaration; shows: string }> = {
  bar: { chart: { ...q, type: 'bar', title: 'Bar', x: 'region', series: [amount] }, shows: 'North · Amount: 150' },
  horizontal_bar: { chart: { ...q, type: 'horizontal_bar', title: 'Horizontal', x: 'region', series: [amount], stack: true }, shows: 'South · Amount: 60' },
  line: { chart: { ...q, type: 'line', title: 'Line', x: 'month', granularity: 'month', series: [amount] }, shows: 'Feb 2026 · Amount: 90' },
  area: { chart: { ...q, type: 'area', title: 'Area', x: 'region', stack: 'percent', series: [amount, { y: 'days' }] }, shows: 'North · Amount: 94.9%' },
  pie: { chart: { ...q, type: 'pie', title: 'Pie', x: 'region', series: [amount] }, shows: 'North: 150 (60%)' },
  donut: { chart: { ...q, type: 'donut', title: 'Donut', x: 'product', series: [amount] }, shows: 'A: 180' },
  combo: { chart: { ...q, type: 'combo', title: 'Combo', x: 'region', series: [{ ...amount, shape: 'bar', axis: 'left' }, { y: 'days', aggregate: 'avg', shape: 'line', axis: 'right' }] }, shows: 'South · days: 8' },
  scatter: { chart: { ...q, type: 'scatter', title: 'Scatter', x: 'days', series: [{ y: 'amount', name: 'Amount' }] }, shows: 'days: 12 · Amount: -20' },
  radar: { chart: { ...q, type: 'radar', title: 'Radar', x: 'product', series: [amount] }, shows: 'B: 90' },
  gauge: { chart: { ...q, type: 'gauge', title: 'Gauge', series: [amount], min: 0, max: 500 }, shows: '250' },
  heatmap: { chart: { ...q, type: 'heatmap', title: 'Heatmap', x: 'region', y2: 'product', series: [amount] }, shows: 'North · B: 50' },
  funnel: { chart: { ...q, type: 'funnel', title: 'Funnel', x: 'stage', series: [{ y: 'amount', aggregate: 'count' }] }, shows: 'Web: 2' },
  gantt: { chart: { ...q, type: 'gantt', title: 'Gantt', x: 'product', from: 'start', to: 'finish', lane: 'lane', category: 'region' }, shows: 'L2 · C: 2026-02-01 →  · no end' },
  treemap: { chart: { ...q, type: 'treemap', title: 'Treemap', x: 'region', levels: ['product'], series: [amount] }, shows: 'North: 150' },
  sankey: { chart: { ...q, type: 'sankey', title: 'Sankey', source: 'stage', target: 'next', series: [{ y: 'amount', aggregate: 'count' }] }, shows: 'Web → Lead: 2' },
  calendar: { chart: { ...q, type: 'calendar', title: 'Calendar', x: 'month', series: [{ y: 'amount', aggregate: 'count' }] }, shows: '2026-03-05: 1' },
  waterfall: { chart: { ...q, type: 'waterfall', title: 'Waterfall', x: 'product', steps: ['A', 'B', { total: 'Subtotal' }, 'C', { total: 'Total' }], series: [amount] }, shows: 'Subtotal: 270' },
  pareto: { chart: { ...q, type: 'pareto', title: 'Pareto', x: 'product', series: [{ y: 'days' }], limit: 2, mark: 80 }, shows: 'C · days: 12' },
  goal: { chart: { ...q, type: 'goal', title: 'Goal', x: 'region', series: [amount], goal: { column: 'target', aggregate: 'max' }, bands: [60] }, shows: 'North · Amount: 150 · target: 150' },
  histogram: { chart: { ...q, type: 'histogram', title: 'Histogram', series: [{ y: 'days' }], bins: 2 }, shows: '2–7 · Rows: 4' },
  box: { chart: { ...q, type: 'box', title: 'Box', x: 'region', series: [{ y: 'days' }] }, shows: 'North · n 2 · 3.5 / 4 / 4.5' },
}

function engine(report: ReportDefinition) {
  current.report = report
  const fake = new FakeEngine()
  fake.minRefetchMs = 20
  fake.defineQuery({ id: 'app.sales', tablesRead: ['sales'], columns: [...COLUMNS], run: (_p, f) => [...ROWS, ...(f.tables.sales ?? []).map((r) => COLUMNS.map((c) => r[c.name] ?? null))] })
  fake.defineQuery({ id: 'app.salaries', tablesRead: ['people'], columns: [{ name: 'salary', type: 'decimal' }], reads: ['field:app.people.salary'], run: () => [['1000.00']] })
  fake.atoms.push(
    atomEntry({ kind: 'screen', id: 'app.sales', ref: 'screen:app.sales' as never, file: 'app/screens/sales/screen.json', definition: { kind: 'screen', id: 'app.sales', title: 'Sales report', view: 'custom' } as never }),
    atomEntry({ kind: 'screen', id: 'app.people', ref: 'screen:app.people' as never, file: 'app/screens/people/screen.json', definition: { kind: 'screen', id: 'app.people', title: 'People', table: 'people', fields: [{ name: 'salary', label: 'Salary', type: 'decimal' }], list: { columns: ['id'] } } as never }),
  )
  ;(fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries.push({ label: 'Sales report', screen: 'app.sales' })
  return fake
}

async function open(fake: FakeEngine) {
  renderApp(fake)
  const user = userEvent.setup()
  await user.click(await within(await screen.findByRole('navigation')).findByRole('link', { name: /Sales report/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Sales report' })).toBeInTheDocument()
  return user
}

const card = (title: string) => screen.findByRole('article', { name: title })

/** The bars drawn on a card, by category (their tooltip text starts with it). */
const barOf = (article: HTMLElement, category: string) => [...article.querySelectorAll('rect[data-index]')].find((r) => r.textContent?.startsWith(`${category} ·`))!

describe('reports · the 21 chart types draw the rows of their query', () => {
  it.each(BASE_CHART_TYPES)('%s', async (type) => {
    const { chart, shows } = BY_TYPE[type]
    await open(engine({ charts: [chart] }))
    const article = await card(String(chart.title))
    const drawing = await within(article).findByRole(type === 'gauge' || type === 'radar' ? 'img' : 'group', { name: String(chart.title) })
    expect(within(article).queryByRole('alert')).toBeNull()
    expect(drawing.querySelectorAll('rect, path, circle, polygon').length).toBeGreaterThan(0)
    expect(article.textContent).toContain(shows)
  })
})

describe('reports · the count axis of a histogram', () => {
  it('does not repeat labels when the counts are small (seen in the app: "0, 1, 1, 2, 2, 3, 3")', async () => {
    const chart = { ...q, type: 'histogram', title: 'Small counts', series: [{ y: 'days' }], bins: 5 } as ChartDeclaration
    await open(engine({ charts: [chart] }))
    const article = await card('Small counts')
    const drawing = await within(article).findByRole('group', { name: 'Small counts' })
    const labels = [...drawing.querySelectorAll('.chart-grid text')].map((t) => t.textContent)
    expect(labels.length).toBeGreaterThan(1)
    expect(new Set(labels).size).toBe(labels.length)
  })
})

describe('reports · indicators, permissions, detail and custom types', () => {
  it('indicators aggregate their column with their filter and format; a denied field is withheld and does not show in any indicator', async () => {
    const fake = engine({
      currency: 'EUR',
      indicators: [
        { ...q, label: 'Sales', column: 'amount', aggregate: 'sum', format: 'currency' },
        { ...q, label: 'North', column: 'amount', aggregate: 'sum', filter: { column: 'region', equals: 'North' }, format: 'integer', tone: 'good' },
        { query: 'app.salaries', label: 'Payroll', column: 'salary', aggregate: 'sum' },
        { query: 'app.salaries', label: 'Top salary', column: 'salary', aggregate: 'max' },
      ],
    })
    fake.deny('field:app.people.salary')
    await open(fake)
    expect(await within(await card('Sales')).findByText('€250.00')).toBeInTheDocument()
    expect(await within(await card('North')).findByText('150')).toBeInTheDocument()
    for (const title of ['Payroll', 'Top salary']) {
      const article = await card(title)
      await waitFor(() => expect(article).toHaveAttribute('data-withheld', 'true'))
      expect(article).toHaveTextContent('Withheld')
      expect(within(article).getByText('field:app.people.salary')).toBeInTheDocument()
      expect(article.textContent).not.toMatch(/\d{3}/)
      expect(article.querySelector('.indicator-value')).toBeNull()
    }
  })

  it('when the field is granted again, the indicator shows it without reloading', async () => {
    const fake = engine({ indicators: [{ query: 'app.salaries', label: 'Payroll', column: 'salary', aggregate: 'sum' }] })
    fake.deny('field:app.people.salary')
    await open(fake)
    const article = await card('Payroll')
    await waitFor(() => expect(article).toHaveAttribute('data-withheld', 'true'))
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => fake.allow('field:app.people.salary', { notify: true }))
    expect(await within(article).findByText('1,000')).toBeInTheDocument()
  })

  it('it keeps itself up to date: a new row changes indicators and charts', async () => {
    const fake = engine({ indicators: [{ ...q, label: 'Sales', column: 'amount', aggregate: 'sum' }], charts: [BY_TYPE.bar.chart] })
    await open(fake)
    expect(await within(await card('Sales')).findByText('250')).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => {
      fake.tables.sales = [{ id: 1, region: 'West', amount: '10.00' }]
      fake.notify({ tables: ['sales'] })
    })
    expect(await within(await card('Sales')).findByText('260')).toBeInTheDocument()
    await waitFor(async () => expect((await card('Bar')).textContent).toContain('West · Amount: 10'))
    // Indicator and chart read the same query: a single read.
    expect(fake.reads.at(-1)!.map((r) => r.id)).toEqual(['app.sales'])
  })

  it('a click on a bar opens the rows that make it up', async () => {
    const user = await open(engine({ charts: [BY_TYPE.bar.chart] }))
    const article = await card('Bar')
    await within(article).findByRole('group', { name: 'Bar' })
    const north = [...article.querySelectorAll('rect[data-index]')].find((r) => r.textContent?.startsWith('North'))!
    await user.click(north)
    const detail = await within(article).findByRole('region', { name: 'Rows behind North' })
    expect(detail).toHaveTextContent('Rows: 2')
    expect(within(detail).getAllByRole('row')).toHaveLength(3)
  })

  it('a column the query does not return is reported on its card; the others carry on', async () => {
    await open(engine({ charts: [{ ...q, type: 'bar', title: 'Broken', x: 'zone', series: [amount] }, BY_TYPE.pie.chart] }))
    expect(await within(await card('Broken')).findByRole('alert')).toHaveTextContent('The query app.sales does not return the columns: zone.')
    expect((await card('Pie')).textContent).toContain('North: 150')
  })

  it('a write to a table the report does not read does not repaint its pieces', async () => {
    const fake = engine({ charts: [{ ...q, type: 'app.stars', title: 'Stars' }] })
    await open(fake)
    expect(await within(await card('Stars')).findByText('stars over 5 rows')).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    const before = painted.stars
    for (let i = 0; i < 3; i++) act(() => fake.notify({ tables: ['notes'] }))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(painted.stars).toBe(before)
  })

  it('a custom type (`app/charts/stars/Chart.tsx`) is declared as `app.stars` and drawn, without touching the base', async () => {
    await open(engine({ charts: [{ ...q, type: 'app.stars', title: 'Stars' }] }))
    expect(await within(await card('Stars')).findByText('stars over 5 rows')).toBeInTheDocument()
  })

  it('a type that does not exist says where its file goes', async () => {
    await open(engine({ charts: [{ ...q, type: 'app.moons', title: 'Moons' }] }))
    expect(await within(await card('Moons')).findByRole('alert')).toHaveTextContent('There is no chart type “app.moons”. A chart type of your own goes in app/charts/moons/Chart.tsx.')
  })
})

describe('reports · what is cut off, denied, broken or badly declared is reported on its card', () => {
  it('a query that arrived cut off at its limit draws no figure in the indicator or the chart', async () => {
    const fake = engine({ indicators: [{ ...q, label: 'Sales', column: 'amount', aggregate: 'sum' }], charts: [BY_TYPE.bar.chart] })
    fake.queryMaxRows = 3
    await open(fake)
    for (const title of ['Sales', 'Bar']) {
      const article = await card(title)
      expect(await within(article).findByRole('alert')).toHaveTextContent('The query app.sales returned more rows than can be read at once')
      expect(article.querySelector('.indicator-value, svg')).toBeNull()
      expect(article.textContent).not.toMatch(/\d{2}/)
    }
  })

  it('when a field is denied with the detail open, the detail closes and does not show what it showed before', async () => {
    const fake = engine({ charts: [{ ...BY_TYPE.bar.chart, query: 'app.private' }] })
    fake.defineQuery({ id: 'app.private', tablesRead: ['sales'], columns: [...COLUMNS], reads: ['field:app.people.salary'], run: () => ROWS })
    const user = await open(fake)
    const article = await card('Bar')
    await within(article).findByRole('group', { name: 'Bar' })
    await user.click(barOf(article, 'North'))
    await within(article).findByRole('region', { name: 'Rows behind North' })
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => fake.deny('field:app.people.salary', { notify: true }))
    await waitFor(() => expect(article).toHaveAttribute('data-withheld', 'true'))
    expect(within(article).queryByRole('region')).toBeNull()
    expect(article.textContent).not.toContain('100.00')
    // When the permission returns, the detail does not reappear on its own.
    act(() => fake.allow('field:app.people.salary', { notify: true }))
    await within(article).findByRole('group', { name: 'Bar' })
    expect(within(article).queryByRole('region')).toBeNull()
  })

  it('the detail writes values like the rest of the interface and shows up to 500 rows', async () => {
    const fake = engine({ charts: [BY_TYPE.bar.chart] })
    fake.tables.sales = Array.from({ length: 520 }, (_, i) => ({ id: i + 1, region: 'West', month: '2026-04-02', amount: '1.00' }))
    const user = await open(fake)
    const article = await card('Bar')
    await within(article).findByRole('group', { name: 'Bar' })
    await user.click(barOf(article, 'West'))
    const detail = await within(article).findByRole('region', { name: 'Rows behind West' })
    expect(detail).toHaveTextContent('Rows: 520')
    expect(within(detail).getAllByRole('row')).toHaveLength(501)
    expect(detail).toHaveTextContent('Apr 2, 2026')
    expect(detail.textContent).not.toContain('2026-04-02')
    expect(detail).toHaveTextContent('500')
  })

  it('bars are drawn with heights proportional to their values', async () => {
    await open(engine({ charts: [BY_TYPE.bar.chart] }))
    const article = await card('Bar')
    await within(article).findByRole('group', { name: 'Bar' })
    const height = (c: string) => Number(barOf(article, c).getAttribute('height'))
    expect(height('North') / height('East')).toBeCloseTo(150 / 40, 1)
    expect(height('South') / height('East')).toBeCloseTo(60 / 40, 1)
  })

  it('a custom type that throws or does not export its component fails on its card; the others carry on', async () => {
    await open(engine({ charts: [{ ...q, type: 'app.broken', title: 'Broken' }, { ...q, type: 'app.nodefault', title: 'No default' }, BY_TYPE.pie.chart] }))
    expect(await within(await card('Broken')).findByRole('alert')).toHaveTextContent('chart app.broken')
    expect(await within(await card('No default')).findByRole('alert')).toHaveTextContent('chart app.nodefault')
    expect((await card('Pie')).textContent).toContain('North: 150')
  })

  it('an app/charts folder with a name that breaks the rule is reported along with the rule', async () => {
    await open(engine({ charts: [{ ...q, type: 'app.risk_dots', title: 'Risk dots' }] }))
    const alert = await within(await card('Risk dots')).findByRole('alert')
    expect(alert).toHaveTextContent('The folder app/charts/Risk-Dots/ is not a chart type: its name must start with a lowercase letter and use only lowercase letters, digits and _')
  })

  it('an out-of-range option fails on its card naming itself; the others carry on', async () => {
    await open(engine({ charts: [{ ...q, type: 'bar', title: 'Too many', x: 'region', series: [amount], limit: 0 }, { ...q, type: 'calendar', title: 'Bad period', x: 'month', series: [amount], period: '2026-13' }, BY_TYPE.pie.chart] }))
    expect(await within(await card('Too many')).findByRole('alert')).toHaveTextContent('The option limit: 0 (1–5000) is not valid.')
    expect(await within(await card('Bad period')).findByRole('alert')).toHaveTextContent('The option period: "2026-13" is not valid.')
    expect((await card('Pie')).textContent).toContain('North: 150')
  })

  it('the app raises how many rows a piece shows with report_max_rows; over it, the piece names the cap', async () => {
    const pieces = () => ({
      tables: [{ ...q, title: 'Wide table', columns: ['region'], limit: 5001 }, { ...q, title: 'Too wide', columns: ['region'], limit: 9001 }],
      grouped: [{ ...q, title: 'Wide groups', group_by: ['region'], columns: [{ column: 'amount', aggregate: 'sum' as const }], order: '-amount', limit: 5001 }],
      charts: [{ ...q, type: 'bar' as const, title: 'Wide bars', x: 'region', series: [amount], limit: 5001 }],
    })
    const fake = engine(pieces())
    fake.statusLimits = { report_max_rows: 9000 }
    await open(fake)
    expect(await within(await card('Too wide')).findByRole('alert')).toHaveTextContent('The option limit: 9001 (1–9000) is not valid.')
    for (const title of ['Wide table', 'Wide groups', 'Wide bars']) expect(within(await card(title)).queryByRole('alert')).toBeNull()
  })

  it('without report_max_rows a piece shows up to 5000 rows', async () => {
    await open(engine({ tables: [{ ...q, title: 'Wide table', columns: ['region'], limit: 5001 }] }))
    expect(await within(await card('Wide table')).findByRole('alert')).toHaveTextContent('The option limit: 5001 (1–5000) is not valid.')
  })

  it('a currency that does not exist or a grid that leaves a chart out are reported on the report', async () => {
    await open(engine({ currency: 'EURO', indicators: [{ ...q, label: 'Sales', column: 'amount', aggregate: 'sum', format: 'currency' }], charts: [BY_TYPE.bar.chart] }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The option currency: EURO is not valid.')
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('a grid with an index that does not exist or that leaves a chart out is reported on the report', async () => {
    await open(engine({ charts: [BY_TYPE.bar.chart, BY_TYPE.pie.chart], layout: [[0]] }))
    expect(await screen.findByRole('alert')).toHaveTextContent('“layout” leaves out the charts 1: every declared chart needs a place in it.')
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('the maximum of a date is shown as a date', async () => {
    await open(engine({ indicators: [{ ...q, label: 'Last sale', column: 'month', aggregate: 'max' }] }))
    expect(await within(await card('Last sale')).findByText('Mar 5, 2026')).toBeInTheDocument()
  })
})
