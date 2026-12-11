import { describe, expect, it } from 'vitest'
import { aggregate, extremeDate, keyComparer, keyOf, passes, toNumber, wallMs } from './data'
import { currencyProblem, dayIn, formatCell, formatKey, formatNumber, weekStartOf } from './format'
import { computeIndicator } from './indicators'
import { defaultLayout, layoutProblem, linear, MAX_TICKS, niceScale, sankeyLayout, sliceAngles, squarify, yearGrid } from './layout'
import { chartTypeOfPath, columnsOfChart, registeredChartTypes, rejectedChartFolders } from './registry'
import {
  boxes,
  calendar,
  categories,
  ChartShapeError,
  gantt,
  gaugeValue,
  goal,
  heatmap,
  histogram,
  pareto,
  percentStack,
  periodRange,
  prettyUnit,
  quantile,
  sankey,
  scatter,
  treemap,
  waterfall,
} from './shapes'
import { BASE_CHART_TYPES, FROM_TODAY } from './types'

// What each piece of a report computes, without React or engine: the oracle is what the same calculation gives in SQL.

const sales = [
  { region: 'North', product: 'A', amount: '100.00', target: 150, units: 3 },
  { region: 'North', product: 'B', amount: '50.00', target: 150, units: 5 },
  { region: 'South', product: 'A', amount: '80.00', target: 100, units: 4 },
  { region: 'South', product: 'C', amount: '-20.00', target: 100, units: 12 },
  { region: 'East', product: 'B', amount: '40.00', target: 50, units: 2 },
  { region: null, product: 'C', amount: null, target: null, units: null },
]

describe('reports · numbers and aggregates as in SQL', () => {
  it('decimals arrive as text; NaN and Infinity are non-numeric; empty is null', () => {
    expect(toNumber('12.50')).toBe(12.5)
    expect(toNumber(7)).toBe(7)
    expect(Number.isNaN(toNumber('NaN'))).toBe(true)
    expect(Number.isNaN(toNumber('-Infinity'))).toBe(true)
    expect(toNumber(null)).toBeNull()
    expect(Number.isNaN(toNumber('abc'))).toBe(true)
  })

  it('sum, avg, max, min ignore nulls; count counts present values; with no values it is null, never 0', () => {
    expect(aggregate(sales, 'amount', 'sum')).toBe(250)
    expect(aggregate(sales, 'amount', 'avg')).toBe(50)
    expect(aggregate(sales, 'amount', 'max')).toBe(100)
    expect(aggregate(sales, 'amount', 'min')).toBe(-20)
    expect(aggregate(sales, 'amount', 'count')).toBe(5)
    expect(aggregate([{ a: null }], 'a', 'sum')).toBeNull()
    expect(Number.isNaN(aggregate([{ a: 1 }, { a: 'Infinity' }], 'a', 'sum'))).toBe(true)
  })

  it('the group key by hour, day or month is the start of the group, without a zone', () => {
    expect(keyOf('2026-10-07T09:41:00', 'hour')).toBe('2026-10-07 09:00:00')
    expect(keyOf('2026-10-07 09:41:00', 'day')).toBe('2026-10-07')
    expect(keyOf('2026-10-07', 'month')).toBe('2026-10-01')
    expect(keyOf(null, 'month')).toBeNull()
  })

  it('format: currency with the code the report declares; percentage in % units; no value is reported', () => {
    const opts = { language: 'en', noValue: '—', nonNumeric: 'NaN!' }
    expect(formatNumber(1234.5, 'currency', { ...opts, currency: 'EUR' })).toBe('€1,234.50')
    expect(formatNumber(1234.5, 'currency', opts)).toBe('1,234.50')
    expect(formatNumber(12.34, 'percent', opts)).toBe('12.3%')
    expect(formatNumber(7.6, 'integer', opts)).toBe('8')
    expect(formatNumber(null, 'number', opts)).toBe('—')
    expect(formatNumber(Number.NaN, 'number', opts)).toBe('NaN!')
  })
})

describe('reports · indicators', () => {
  const columns = (['region', 'product', 'amount', 'target', 'units'] as const).map((name) => ({ name, type: name === 'region' || name === 'product' ? 'text' as const : 'decimal' as const }))
  it('aggregates its column over the rows that meet its filter', () => {
    expect(computeIndicator({ query: 'q', label: 'x', column: 'amount', aggregate: 'sum' }, sales, columns)).toEqual({ kind: 'value', value: 250, rows: 6 })
    expect(computeIndicator({ query: 'q', label: 'x', column: 'amount', aggregate: 'sum', filter: { column: 'region', equals: 'North' } }, sales, columns)).toMatchObject({ value: 150, rows: 2 })
    expect(computeIndicator({ query: 'q', label: 'x', column: 'units', aggregate: 'count', filter: { column: 'units', greater_than: 3 } }, sales, columns)).toMatchObject({ value: 3 })
    expect(computeIndicator({ query: 'q', label: 'x', column: 'units', aggregate: 'max', filter: { column: 'units', less_than: 5 } }, sales, columns)).toMatchObject({ value: 4 })
  })

  it('with no matching rows, the sum is 0 and the average, maximum and minimum are "no value"; a column the query does not return is reported', () => {
    expect(computeIndicator({ query: 'q', label: 'x', column: 'amount', aggregate: 'sum', filter: { column: 'region', equals: 'West' } }, sales, columns)).toMatchObject({ value: 0, rows: 0 })
    for (const how of ['avg', 'max', 'min'] as const) {
      expect(computeIndicator({ query: 'q', label: 'x', column: 'amount', aggregate: how, filter: { column: 'region', equals: 'West' } }, sales, columns)).toMatchObject({ value: null, rows: 0 })
    }
    expect(computeIndicator({ query: 'q', label: 'x', column: 'margin', aggregate: 'sum', filter: { column: 'zone', equals: 1 } }, sales, columns)).toEqual({ kind: 'missing', columns: ['margin', 'zone'] })
  })

  it('the filter compares numbers by value, texts by their text and booleans as is', () => {
    expect(passes({ a: '5.0' }, { column: 'a', equals: 5 })).toBe(true)
    expect(passes({ a: true }, { column: 'a', equals: true })).toBe(true)
    expect(passes({ a: 'true' }, { column: 'a', equals: true })).toBe(false)
    expect(passes({ a: null }, { column: 'a', greater_than: 0 })).toBe(false)
  })
})

describe('reports · shape of each chart type', () => {
  it('by category: one per x value; x ascending, empty last; order by series and limit', () => {
    const data = categories({ type: 'bar', x: 'region', series: [{ y: 'amount' }, { y: 'units', aggregate: 'max' }] }, sales)
    expect(data.keys).toEqual(['East', 'North', 'South', null])
    expect(data.values).toEqual([[40, 150, 60, null], [2, 5, 12, null]])
    const ordered = categories({ type: 'bar', x: 'region', series: [{ y: 'amount' }], order: '-amount', limit: 2 }, sales)
    expect(ordered.keys).toEqual(['North', 'South'])
    expect(ordered.truncated).toBe(true)
    expect(() => categories({ type: 'bar', x: 'region', series: [{ y: 'amount' }], order: 'cost' }, sales)).toThrow(ChartShapeError)
  })

  it('pie, donut and funnel go from largest to smallest; with granularity, chronological', () => {
    expect(categories({ type: 'pie', x: 'region', series: [{ y: 'amount' }] }, sales).keys).toEqual(['North', 'South', 'East', null])
    const rows = [{ d: '2026-02-03', v: 1 }, { d: '2026-01-09', v: 5 }, { d: '2026-01-20', v: 1 }]
    expect(categories({ type: 'donut', x: 'd', granularity: 'month', series: [{ y: 'v' }] }, rows)).toMatchObject({ keys: ['2026-01-01', '2026-02-01'], values: [[6, 1]] })
  })

  it('stacked to 100 %: percentage per category or its signal (negative, zero total, non-numeric)', () => {
    const pct = percentStack({ keys: ['a', 'b', 'c', 'd'], values: [[1, -1, 0, Number.NaN], [3, 2, 0, 1]], truncated: false })
    expect(pct.values[0]![0]).toBe(25)
    expect(pct.values[1]![0]).toBe(75)
    expect(pct.signals).toEqual([null, 'negative', 'zero_total', 'non_numeric'])
  })

  it('waterfall: steps in their order, running totals, what is outside in a step after the last data one', () => {
    const steps = waterfall({ x: 'product', steps: ['A', 'B', { total: 'Subtotal' }, 'D', { total: 'Total' }], series: [{ y: 'amount' }] }, sales)
    expect(steps.map((s) => [s.label, s.kind, s.from, s.to])).toEqual([
      ['A', 'data', 0, 180],
      ['B', 'data', 180, 270],
      ['Subtotal', 'total', 0, 270],
      ['D', 'data', 270, 270],
      [null, 'outside', 270, 250],
      ['Total', 'total', 0, 250],
    ])
    expect(steps[3]!.empty).toBe(true)
  })

  it('Pareto: largest to smallest, the N largest and "Others"; the cumulative reaches 100 %', () => {
    const data = pareto({ x: 'product', series: [{ y: 'units', aggregate: 'sum' }], limit: 1 }, sales)
    expect(data.bars.map((b) => [b.key, b.value, b.others, b.count])).toEqual([['C', 12, false, 1], [null, 14, true, 2]])
    expect(data.cumulative[0]).toBeCloseTo((100 * 12) / 26)
    expect(data.cumulative.at(-1)).toBe(100)
    expect(pareto({ x: 'product', series: [{ y: 'units' }] }, [{ product: 'a', units: 0 }]).signal).toBe('zero_total')
  })

  it('goal versus actual: progress with its goal aggregated separately, bands and signals', () => {
    const data = goal({ x: 'region', series: [{ y: 'amount' }], goal: { column: 'target', aggregate: 'max' }, bands: [60, 90] }, sales)
    const by = Object.fromEntries(data.rows.map((r) => [String(r.key), r]))
    expect(by.North).toMatchObject({ actual: 150, goal: 150, progress: 100, tone: 'good' })
    expect(by.South).toMatchObject({ actual: 60, goal: 100, progress: 60, tone: 'warn' })
    expect(by.East).toMatchObject({ actual: 40, goal: 50, progress: 80, tone: 'warn' })
    expect(by.null).toMatchObject({ progress: null, signal: 'goal_null', tone: 'none' })
    expect(goal({ x: 'r', series: [{ y: 'a' }], goal: { column: 'g', aggregate: 'sum' } }, [{ r: 'x', a: 5, g: 0 }]).rows[0]!.signal).toBe('goal_zero')
  })

  it('histogram: equal bins, aligned width or automatic; the last one closed; nulls and non-numeric apart', () => {
    const rows = [1, 2, 2, 3, 9, 10, null, 'NaN'].map((v) => ({ v }))
    const equal = histogram({ series: [{ y: 'v' }], bins: 3 }, rows)
    expect(equal.bins.map((b) => [b.from, b.to, b.count])).toEqual([[1, 4, 4], [4, 7, 0], [7, 10, 2]])
    expect(equal.bins.at(-1)!.closed).toBe(true)
    expect([equal.nulls, equal.nonNumeric]).toEqual([1, 1])
    const aligned = histogram({ series: [{ y: 'v' }], width: 5 }, rows)
    expect(aligned.bins.map((b) => [b.from, b.count])).toEqual([[0, 4], [5, 2]])
    expect(histogram({ series: [{ y: 'v' }] }, rows).bins.reduce((a, b) => a + b.count, 0)).toBe(6)
    expect(prettyUnit(3.2)).toBe(5)
    expect(prettyUnit(9.4)).toBe(10)
    expect(prettyUnit(0.7)).toBe(0.5)
  })

  it('box: type 7 quartiles, Tukey whiskers and outliers', () => {
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75)
    const { boxes: [box] } = boxes({ series: [{ y: 'v' }] }, [1, 2, 3, 4, 5, 6, 100].map((v) => ({ v })))
    expect(box).toMatchObject({ n: 7, q1: 2.5, median: 4, q3: 5.5, low: 1, high: 6, outliers: [100], outliersAbove: 1 })
    expect(boxes({ x: 'region', series: [{ y: 'units' }] }, sales).boxes.map((b) => b.key)).toEqual(['East', 'North', 'South', null])
  })

  it('heat map, scatter and gauge', () => {
    const heat = heatmap({ x: 'region', y2: 'product', series: [{ y: 'amount' }] }, sales)
    expect(heat.xs).toEqual(['East', 'North', 'South', null])
    expect(heat.cells.find((c) => heat.xs[c.x] === 'North' && heat.ys[c.y] === 'A')!.value).toBe(100)
    expect(scatter({ x: 'units', series: [{ y: 'amount' }] }, sales).points[0]!.map(([x, y]) => [x, y])).toEqual([[3, 100], [5, 50], [4, 80], [12, -20], [2, 40]])
    expect(gaugeValue({ series: [{ y: 'amount' }], min: 0, max: 500 }, sales)).toEqual({ value: 250, ratio: 0.5 })
  })

  it('Sankey: pairs with their signal; what closes a cycle is not drawn; layers by the longest path', () => {
    const rows = [
      { a: 'Web', b: 'Lead', n: 5 },
      { a: 'Lead', b: 'Sale', n: 3 },
      { a: 'Sale', b: 'Web', n: 1 },
      { a: 'Lead', b: 'Lead', n: 2 },
      { a: null, b: 'Sale', n: 1 },
    ]
    const data = sankey({ source: 'a', target: 'b', series: [{ y: 'n' }] }, rows)
    expect(data.links.map((l) => `${l.source}>${l.target}`)).toEqual(['Web>Lead', 'Lead>Sale'])
    expect(data.skipped.map((s) => s.signal).sort()).toEqual(['cycle', 'self_loop', 'source_null'])
    expect(Object.fromEntries(data.nodes.map((n) => [n.name, n.layer]))).toEqual({ Web: 0, Lead: 1, Sale: 2 })
  })

  it('treemap: hierarchy with parents summing their leaves; negative or empty has no area', () => {
    const data = treemap({ x: 'region', levels: ['product'], series: [{ y: 'amount' }] }, sales)
    expect(data.root.children.map((c) => [c.path[0], c.value])).toEqual([['North', 150], ['South', 80], ['East', 40], [null, 0]])
    expect(data.withoutArea).toBe(2)
    const areas = squarify([6, 3, 1], { x: 0, y: 0, w: 100, h: 50 }).map((r) => r.w * r.h)
    expect(areas.reduce((a, b) => a + b, 0)).toBeCloseTo(5000)
    expect(areas[0]).toBeCloseTo(3000)
  })

  it('calendar: one value per day; period by year, month, quarter or dates; up to 2 years, the most recent', () => {
    expect(periodRange(2026)).toEqual(['2026-01-01', '2026-12-31'])
    expect(periodRange('2024-02')).toEqual(['2024-02-01', '2024-02-29'])
    expect(periodRange('2026-Q3')).toEqual(['2026-07-01', '2026-09-30'])
    expect(periodRange('2026-T1')).toEqual(['2026-01-01', '2026-03-31'])
    const rows = [{ d: '2024-05-01' }, { d: '2025-01-02' }, { d: '2026-03-04T10:00:00' }, { d: '2026-03-04' }, { d: null }]
    const data = calendar({ x: 'd', series: [{ y: 'd', aggregate: 'count' }] }, rows, '2026-11-24')
    expect(data.years).toEqual([2025, 2026])
    expect(data.days.get('2026-03-04')).toEqual({ value: 2, rows: 2 })
    expect(data.truncated).toBe(true)
    expect(data.unpaintable).toBe(1)
    expect(calendar({ x: 'd', series: [{ y: 'd', aggregate: 'count' }] }, [], '2026-11-24').years).toEqual([2026])
    expect(yearGrid(2026).length).toBe(365)
  })

  it('Gantt: by start, end and label; signals; by lane in the order of appearance', () => {
    const rows = [
      { t: 'b', s: '2026-01-05', e: '2026-01-09', l: 'L2' },
      { t: 'a', s: '2026-01-01', e: '2026-01-03', l: 'L1' },
      { t: 'c', s: '2026-01-02', e: null, l: 'L2' },
      { t: 'd', s: '2026-01-04', e: '2026-01-01', l: 'L1' },
      { t: 'e', s: null, e: '2026-01-01', l: 'L1' },
    ]
    const data = gantt({ x: 't', from: 's', to: 'e', lane: 'l' }, rows)
    expect(data.rows.map((r) => [r.label, r.signal])).toEqual([['a', null], ['d', 'inverted'], ['e', 'no_start'], ['c', 'no_end'], ['b', null]])
  })

  it('round scales that include zero and the default grid', () => {
    expect(niceScale([3, 47])).toEqual({ min: 0, max: 50, ticks: [0, 10, 20, 30, 40, 50] })
    // A count axis does not repeat labels: without `integer` the ticks would go in steps of 0.5.
    expect(niceScale([1, 2, 3], { integer: true }).ticks).toEqual([0, 1, 2, 3])
    expect(niceScale([1, 2, 3]).ticks).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3])
    expect(defaultLayout(3)).toEqual([[0, 1], [2]])
    expect(defaultLayout(1)).toEqual([[0]])
  })
})

describe('reports · the 21 types and registration by presence', () => {
  it('the base ships 21 types, one per earlier Spanish name, none missing nor renamed to something else', () => {
    expect(BASE_CHART_TYPES).toHaveLength(21)
    expect(Object.keys(FROM_TODAY).sort()).toEqual(
      ['barras', 'barras_horizontales', 'linea', 'area', 'pastel', 'dona', 'combinada', 'dispersion', 'radar', 'gauge', 'heatmap', 'embudo', 'gantt', 'mosaico', 'sankey', 'calendario', 'cascada', 'pareto', 'meta', 'histograma', 'caja'].sort(),
    )
    expect(new Set(Object.values(FROM_TODAY))).toEqual(new Set(BASE_CHART_TYPES))
    const registered = registeredChartTypes()
    for (const type of BASE_CHART_TYPES) expect(registered, type).toContain(type)
  })

  it('a Chart.tsx in the app folder is the type `app.<folder>`; one in the base, its name', () => {
    expect(chartTypeOfPath('./charts/bar/Chart.tsx')).toBe('bar')
    expect(chartTypeOfPath('/home/me/app/charts/stars/Chart.tsx')).toBe('app.stars')
    expect(chartTypeOfPath('../../../../app/charts/progress_ring/Chart.tsx')).toBe('app.progress_ring')
    expect(chartTypeOfPath('C:\\me\\app\\charts\\stars\\Chart.tsx')).toBe('app.stars')
    expect(chartTypeOfPath('/home/me/app/charts/stars/Other.tsx')).toBeNull()
  })

  it.skipIf(process.env.VILLAPPS_TEST_APP !== 'example')('the example\'s custom type (charts/tally) is found by being in its folder, without touching the base', () => {
    expect(registeredChartTypes()).toContain('app.tally')
  })

  it('the columns a declaration names, to report any that are missing', () => {
    expect(columnsOfChart({ query: 'q', type: 'goal', title: 't', x: 'r', series: [{ y: 'a' }], goal: { column: 'g', aggregate: 'max' } })).toEqual(['r', 'a', 'g'])
    expect(columnsOfChart({ query: 'q', type: 'sankey', title: 't', source: 's', target: 'd', series: [{ y: 'n' }] })).toEqual(['s', 'd', 'n'])
  })
})

// ——— Review fixes: each test fails without its fix ———

const ctxIn = (timeZone: string, language = 'en') => ({ timeZone, compare: keyComparer(language) })
/** Fixed UTC−6, without daylight saving time (the `Etc/GMT+N` names carry the sign reversed). */
const UTC_6 = 'Etc/GMT+6'
const shapeError = (fn: () => unknown): ChartShapeError => {
  try {
    fn()
  } catch (error) {
    if (error instanceof ChartShapeError) return error
    throw error
  }
  throw new Error('no lanzó')
}

describe('reports · scales that always terminate', () => {
  it.each([
    [[0.3, 0.30000000000000004]],
    [[5, 5.000000000000001]],
    [[9e18, 9e18 + 2048]],
  ])('niceScale(%j, { zero: false }) ends with finite, bounded ticks', (values) => {
    const scale = niceScale(values, { zero: false })
    expect(scale.ticks.length).toBeGreaterThan(1)
    expect(scale.ticks.length).toBeLessThanOrEqual(MAX_TICKS + 1)
    expect(scale.ticks.every(Number.isFinite)).toBe(true)
    expect(scale.min).toBeLessThanOrEqual(Math.min(...values))
    expect(scale.max).toBeGreaterThanOrEqual(Math.max(...values))
  })
})

describe('reports · values that are not numbers and sums with no rows', () => {
  it('a present value that cannot be read as a number makes the aggregate non-numeric; nulls are still skipped', () => {
    const rows = ['10', '$5.00', 'N/A', '1,000.50'].map((a) => ({ a }))
    for (const how of ['sum', 'avg', 'max', 'min'] as const) expect(Number.isNaN(aggregate(rows, 'a', how))).toBe(true)
    expect(aggregate(rows, 'a', 'count')).toBe(4)
    expect(aggregate([{ a: '10' }, { a: null }, { a: '2.5' }], 'a', 'sum')).toBe(12.5)
    expect(Number.isNaN(toNumber(true))).toBe(true)
    expect(formatNumber(aggregate(rows, 'a', 'sum'), 'number', { language: 'en', noValue: '—', nonNumeric: 'Not a number' })).toBe('Not a number')
  })

  it('the sum indicator with no rows is 0; with an unreadable value, non-numeric', () => {
    const columns = [{ name: 'a', type: 'decimal' as const }]
    expect(computeIndicator({ query: 'q', label: 'x', column: 'a', aggregate: 'sum' }, [], columns)).toMatchObject({ kind: 'value', value: 0 })
    expect(computeIndicator({ query: 'q', label: 'x', column: 'a', aggregate: 'avg' }, [], columns)).toMatchObject({ kind: 'value', value: null })
    const bad = computeIndicator({ query: 'q', label: 'x', column: 'a', aggregate: 'sum' }, [{ a: '1' }, { a: 'N/A' }], columns)
    expect(bad.kind === 'value' && Number.isNaN(bad.value)).toBe(true)
  })

  it('a query cut off at its limit gives no figure in the indicator', () => {
    expect(computeIndicator({ query: 'q', label: 'x', column: 'a', aggregate: 'sum' }, [{ a: '1' }], [{ name: 'a', type: 'decimal' }], true)).toEqual({ kind: 'truncated' })
  })
})

describe('reports · dates in the viewer\'s zone and date maximums', () => {
  const instant = '2026-10-07T03:30:00Z'

  it('an instant falls on different days in UTC and in UTC−6; a date with no time does not change', () => {
    expect(keyOf(instant, 'day', 'UTC')).toBe('2026-10-07')
    expect(keyOf(instant, 'day', UTC_6)).toBe('2026-10-06')
    expect(keyOf(instant, 'hour', UTC_6)).toBe('2026-10-06 21:00:00')
    expect(keyOf('2026-10-01T02:00:00+00:00', 'month', UTC_6)).toBe('2026-09-01')
    expect(keyOf('2026-10-07', 'day', UTC_6)).toBe('2026-10-07')
    expect(keyOf('2026-10-07 23:30:00', 'day', UTC_6)).toBe('2026-10-07')
    expect(dayIn(new Date(instant), UTC_6)).toBe('2026-10-06')
  })

  it('charts group, and draw the calendar and the Gantt, in that zone', () => {
    const rows = [{ at: instant, v: 1 }, { at: '2026-10-07T12:00:00Z', v: 2 }]
    const chart = { type: 'bar', x: 'at', granularity: 'day' as const, series: [{ y: 'v' }] }
    expect(categories(chart, rows, ctxIn('UTC')).keys).toEqual(['2026-10-07'])
    expect(categories(chart, rows, ctxIn(UTC_6))).toMatchObject({ keys: ['2026-10-06', '2026-10-07'], values: [[1, 2]] })
    const cal = calendar({ x: 'at', series: [{ y: 'v' }] }, rows, '2026-10-06', ctxIn(UTC_6))
    expect([...cal.days.keys()].sort()).toEqual(['2026-10-06', '2026-10-07'])
    const g = gantt({ x: 'n', from: 'a', to: 'b' }, [{ n: 't', a: instant, b: '2026-10-07T12:00:00Z' }], ctxIn(UTC_6))
    expect(g.rows[0]!.start).toBe(Date.UTC(2026, 9, 6, 21, 30))
    expect(wallMs('2026-10-07', UTC_6)).toBe(Date.UTC(2026, 9, 7))
    expect(formatKey('2026-10-06', 'day', 'en', '—')).toBe('Oct 6, 2026')
  })

  it('the maximum and minimum of a date or date-time is that date, not "no value"', () => {
    const rows = [{ d: '2026-03-05', t: '2026-03-05T10:00:00Z' }, { d: '2026-01-02', t: '2026-03-05T09:00:00-06:00' }, { d: null, t: null }]
    const columns = [{ name: 'd', type: 'date' as const }, { name: 't', type: 'datetime' as const }]
    expect(computeIndicator({ query: 'q', label: 'x', column: 'd', aggregate: 'max' }, rows, columns)).toEqual({ kind: 'date', value: '2026-03-05', rows: 3 })
    expect(computeIndicator({ query: 'q', label: 'x', column: 'd', aggregate: 'min' }, rows, columns)).toMatchObject({ kind: 'date', value: '2026-01-02' })
    expect(computeIndicator({ query: 'q', label: 'x', column: 't', aggregate: 'max' }, rows, columns)).toMatchObject({ kind: 'date', value: '2026-03-05T09:00:00-06:00' })
    expect(extremeDate([{ d: 'soon' }], 'd', 'max')).toBeNaN()
    expect(computeIndicator({ query: 'q', label: 'x', column: 'd', aggregate: 'max' }, [], columns)).toMatchObject({ kind: 'date', value: null })
  })
})

describe('reports · out-of-range options fail naming themselves', () => {
  it.each([['2026-13'], ['2026-Q5'], ['2026-00'], [['2026-05-01', '2026-01-01']], [['2026-02-30', '2026-03-01']], ['spring'], [1800]])('period %j', (period) => {
    const error = shapeError(() => periodRange(period as never))
    expect(error.rule).toBe('invalid_option')
    expect(error.detail).toMatch(/^period: /)
  })

  it('limit, bins and width out of range; the box limit is 50', () => {
    const chart = { type: 'bar', x: 'region', series: [{ y: 'amount' }] }
    for (const limit of [0, 5001, 1.5, -3]) expect(shapeError(() => categories({ ...chart, limit }, sales)).detail).toMatch(/^limit: /)
    expect(categories({ ...chart, limit: 5000 }, sales).keys).toHaveLength(4)
    for (const bins of [1, 101, 2.5]) expect(shapeError(() => histogram({ series: [{ y: 'units' }], bins }, sales)).detail).toMatch(/^bins: /)
    for (const width of [0, -1]) expect(shapeError(() => histogram({ series: [{ y: 'units' }], width }, sales)).detail).toMatch(/^width: /)
    expect(shapeError(() => boxes({ x: 'region', series: [{ y: 'units' }], limit: 51 }, sales)).detail).toBe('limit: 51 (1–50)')
    expect(shapeError(() => sankey({ source: 'region', target: 'product', series: [{ y: 'units' }], limit: 0 }, sales)).detail).toMatch(/^limit: /)
  })

  it('a badly written or nonexistent currency is reported; an ISO 4217 one passes', () => {
    expect(currencyProblem('EUR')).toBeNull()
    expect(currencyProblem(undefined)).toBeNull()
    for (const bad of ['eur', 'EURO', '€', 'XQZ']) expect(currencyProblem(bad)?.message).toBe(`currency: ${bad}`)
  })

  it('the grid: indexes that do not exist, repeated ones, or charts left out', () => {
    expect(layoutProblem([[0, 1], [2]], 3)).toBeNull()
    expect(layoutProblem([[0, 3]], 3)).toEqual({ rule: 'invalid_option', detail: 'layout: 3 (0–2)' })
    expect(layoutProblem([[0, 0], [1]], 2)).toEqual({ rule: 'invalid_option', detail: 'layout: 0 ×2' })
    expect(layoutProblem([[0, 1.5]], 2)?.rule).toBe('invalid_option')
    expect(layoutProblem([[0]], 3)).toEqual({ rule: 'layout_missing', detail: '1, 2' })
  })
})

describe('reports · formats and calendar', () => {
  const opts = (language: string) => ({ language, noValue: '—', nonNumeric: '?' })
  it('number with at most one decimal; percent as a number followed by "%"', () => {
    expect(formatNumber(1234.56, 'number', opts('en'))).toBe('1,234.6')
    expect(formatNumber(12.34, 'percent', opts('es'))).toBe('12,3%')
    expect(formatNumber(12.34, 'percent', opts('en'))).toBe('12.3%')
    expect(formatNumber(1234.5, 'currency', { ...opts('es'), currency: 'EUR' })).toMatch(/^1234,50\s€$|^1\.234,50\s€$/)
  })

  it('the calendar week starts according to the language', () => {
    expect(['es', 'en', 'hi', 'zh-CN', 'ru', 'ar'].map(weekStartOf)).toEqual([0, 0, 0, 1, 1, 6])
    // January 1, 2026 is a Thursday: with the week starting on Sunday it is day 4; from Saturday, day 5.
    expect(yearGrid(2026, 0)[0]).toMatchObject({ weekday: 4, week: 0 })
    expect(yearGrid(2026, 6)[0]).toMatchObject({ weekday: 5, week: 0 })
    expect(yearGrid(2026, 0)[3]).toMatchObject({ day: '2026-01-04', weekday: 0, week: 1 })
  })

  it('a detail cell is written as in the rest of the interface', () => {
    const o = { language: 'en', timeZone: UTC_6, yes: 'Yes', no: 'No' }
    expect(formatCell(true, 'boolean', o)).toBe('Yes')
    expect(formatCell('2026-10-07', 'date', o)).toBe('Oct 7, 2026')
    expect(formatCell('2026-10-07T03:30:00Z', 'datetime', o)).toMatch(/^Oct 6, 2026, 9:30\sPM$/)
    expect(formatCell('12.50', 'decimal', o)).toBe('12.50')
    expect(formatCell({ a: 1 }, 'json', o)).toBe('{"a":1}')
    expect(formatCell(null, 'text', o)).toBe('')
  })
})

describe('reports · category order and folder names', () => {
  it('keys are sorted by language and numbers by value, transitively', () => {
    const compare = keyComparer('en')
    expect(['10', '2', null, '1', 'b', 'a'].sort(compare)).toEqual(['1', '2', '10', 'a', 'b', null])
    const keys = ['a10', 'a9', 'B', 'b', 'a', '-1', '1e3', 'x']
    const sorted = [...keys].sort(compare)
    for (let i = 0; i < sorted.length; i += 1) for (let j = i + 1; j < sorted.length; j += 1) expect(compare(sorted[i]!, sorted[j]!)).toBeLessThanOrEqual(0)
    expect(categories({ type: 'bar', x: 'k', series: [{ y: 'v' }] }, ['10', '9', '100'].map((k) => ({ k, v: 1 }))).keys).toEqual(['9', '10', '100'])
  })

  it('negative and decimal numeric keys are sorted by value, before texts', () => {
    const compare = keyComparer('en')
    expect(['1.5', '-3', '10', '1.25', '-10', 'a', '2'].sort(compare)).toEqual(['-10', '-3', '1.25', '1.5', '2', '10', 'a'])
    const x = ['-3', '1.5', '1.25', '10'].map((k, i) => ({ k, v: i }))
    expect(categories({ type: 'line', x: 'k', series: [{ y: 'v' }] }, x).keys).toEqual(['-3', '1.25', '1.5', '10'])
  })

  it('an app/charts folder with a hyphen or uppercase is not a type and is reported', () => {
    const loaders = { '/a/app/charts/Risk-Dots/Chart.tsx': async () => ({}), '/a/app/charts/ok_2/Chart.tsx': async () => ({}), '/a/app/charts/Big/Chart.tsx': async () => ({}) }
    expect(registeredChartTypes(loaders)).toEqual(['app.ok_2'])
    expect(rejectedChartFolders(loaders)).toEqual(['Big', 'Risk-Dots'])
  })
})

describe('reports · geometry by family', () => {
  it('categories: the height of each bar is proportional to its value', () => {
    const y = linear([0, 200], [260, 20])
    const heights = [50, 100, 200].map((v) => y(0) - y(v))
    expect(heights[1]! / heights[0]!).toBeCloseTo(2)
    expect(heights[2]! / heights[0]!).toBeCloseTo(4)
  })

  it('slices: the angles add up to the full turn and each is its share', () => {
    const angles = sliceAngles([150, 60, 40, 0, -5])
    const spans = angles.map((a) => (a ? a[1] - a[0] : 0))
    expect(spans.reduce((a, b) => a + b, 0)).toBeCloseTo(Math.PI * 2)
    expect(spans[0]! / (Math.PI * 2)).toBeCloseTo(0.6)
    expect(angles[3]).toBeNull()
    expect(angles[4]).toBeNull()
  })

  it('treemap: the area of each rectangle is proportional to its value and covers the whole', () => {
    const rects = squarify([60, 30, 10], { x: 0, y: 0, w: 100, h: 50 })
    const areas = rects.map((r) => r.w * r.h)
    expect(areas.reduce((a, b) => a + b, 0)).toBeCloseTo(5000)
    expect(areas[0]! / areas[2]!).toBeCloseTo(6)
  })

  it('Sankey: the thickness of each link is proportional to its value', () => {
    const { links } = sankeyLayout([{ name: 'a', layer: 0, value: 30 }, { name: 'b', layer: 1, value: 20 }, { name: 'c', layer: 1, value: 10 }], [{ source: 'a', target: 'b', value: 20 }, { source: 'a', target: 'c', value: 10 }], { width: 600, height: 300, nodeWidth: 10, gap: 8 })
    expect(links[0]!.width / links[1]!.width).toBeCloseTo(2)
  })

  it('distribution and goal: the box spans the first to the third quartile and progress is the share of the goal', () => {
    const b = boxes({ series: [{ y: 'v' }] }, [1, 2, 3, 4, 5].map((v) => ({ v }))).boxes[0]!
    expect([b.q1, b.median, b.q3]).toEqual([2, 3, 4])
    expect(goal({ x: 'k', series: [{ y: 'a' }], goal: { column: 'g', aggregate: 'max' } }, [{ k: 'x', a: 30, g: 120 }]).rows[0]!.progress).toBe(25)
  })

  it('matrix and time: each cell in its column and row; the Gantt bars from their start to their end', () => {
    const h = heatmap({ x: 'region', y2: 'product', series: [{ y: 'units' }] }, sales.filter((r) => r.region))
    const cell = h.cells.find((c) => h.xs[c.x] === 'South' && h.ys[c.y] === 'C')!
    expect(cell.value).toBe(12)
    const g = gantt({ x: 'n', from: 'a', to: 'b' }, [{ n: 't', a: '2026-01-01', b: '2026-01-11' }])
    expect((g.rows[0]!.end! - g.rows[0]!.start!) / 86_400_000).toBe(10)
  })
})
