import { describe, expect, it } from 'vitest'
import { keyComparer } from './data'
import { appliedValues, bindParams, defaultValues, filtersProblem, instantOfWall, paramValue, periodEnds, presetRange, problemOf } from './filters'
import { compareCells, flatten, groupTree, nodeId } from './grouped'
import { chartMarks, rowMarks } from './highlight'
import { DATE_PRESETS, type GroupedDeclaration, type ReportFilter } from './types'
import { brushOf, scaled, scaledWindow, type RangeZoom } from './zoom'

// The pure parts of what reports were missing: periods, per-query parameters, grouped tree, highlighting and zoom.

const clock = { today: '2026-11-28', weekStart: 0 }

describe('filters · periods', () => {
  it.each([
    ['today', '2026-11-28', '2026-11-28'],
    ['yesterday', '2026-11-27', '2026-11-27'],
    ['last_7_days', '2026-11-22', '2026-11-28'],
    ['last_30_days', '2026-10-30', '2026-11-28'],
    ['this_week', '2026-11-22', '2026-11-28'],
    ['last_week', '2026-11-15', '2026-11-21'],
    ['this_month', '2026-11-01', '2026-11-30'],
    ['last_month', '2026-10-01', '2026-10-31'],
    ['this_quarter', '2026-10-01', '2026-12-31'],
    ['last_quarter', '2026-07-01', '2026-09-30'],
    ['this_year', '2026-01-01', '2026-12-31'],
    ['last_year', '2025-01-01', '2025-12-31'],
  ] as const)('%s', (preset, from, to) => expect(presetRange(preset, clock)).toEqual({ from, to }))

  it('the week starts on the language\'s day, and year changes and leap years come out right', () => {
    expect(presetRange('this_week', { today: '2026-11-29', weekStart: 1 })).toEqual({ from: '2026-11-23', to: '2026-11-29' })
    expect(presetRange('this_week', { today: '2026-11-29', weekStart: 6 })).toEqual({ from: '2026-11-28', to: '2026-12-04' })
    expect(presetRange('last_month', { today: '2026-01-31', weekStart: 0 })).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(presetRange('last_quarter', { today: '2026-02-01', weekStart: 0 })).toEqual({ from: '2025-10-01', to: '2025-12-31' })
    expect(presetRange('last_month', { today: '2028-03-15', weekStart: 0 })).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    for (const p of DATE_PRESETS) expect(presetRange(p, clock).from <= presetRange(p, clock).to).toBe(true)
  })
})

describe('filters · what each query receives', () => {
  const period: ReportFilter = { type: 'period', label: 'When', from: 'since', to: 'until', default: 'this_month' }
  const region: ReportFilter = { type: 'choice', label: 'Region', param: 'region', choices: ['North'] }
  const amount: ReportFilter = { type: 'number', label: 'At least', param: 'min' }
  const paid: ReportFilter = { type: 'boolean', label: 'Paid', param: 'paid' }
  const filters = [period, region, amount, paid]

  it('starts from what is declared, and an empty control sends nothing', () => {
    const values = defaultValues(filters)
    expect(periodEnds(period, values, clock)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect([...appliedValues(filters, values, clock).keys()]).toEqual(['since', 'until'])
  })

  it('sends only the parameters the query declares, with their type, and reports those that do not narrow it', () => {
    const applied = appliedValues(filters, { 'since~until::from': '2026-01-05', 'since~until::to': '2026-01-06', region: 'North', min: '12.5', paid: 'false' }, clock)
    expect(bindParams({ min: 1, other: 'x' }, [{ name: 'since', type: 'date' }, { name: 'min', type: 'decimal' }, { name: 'other', type: 'text' }, { name: 'paid', type: 'boolean' }], applied, 'UTC')).toEqual({
      params: { since: '2026-01-05', min: 12.5, other: 'x', paid: false },
      // The period is used through one of its endpoints; the region is not.
      ignored: [region],
      unfit: [],
    })
    // More digits than a number can hold: as text, without rounding.
    expect(paramValue({ text: '9007199254740993', edge: undefined, filter: amount } as never, 'integer', 'UTC')).toBe('9007199254740993')
    // 12.5 does not fit in an integer: it is reported, and the piece's parameter wins.
    expect(bindParams({ min: 1 }, [{ name: 'min', type: 'integer' }], applied, 'UTC')).toMatchObject({ params: { min: 1 }, unfit: [amount] })
    expect(bindParams({ a: 1 }, null, new Map(), 'UTC')).toEqual({ params: { a: 1 }, ignored: [], unfit: [] })
  })

  it('a period over date-time runs from the start of the first day to the last instant of the last, in the viewer\'s zone', () => {
    const start = { text: '2026-11-01', edge: 'start' as const, filter: period }
    const end = { text: '2026-11-01', edge: 'end' as const, filter: period }
    // The day New York changes its clock lasts 25 hours.
    expect(paramValue(start, 'datetime', 'America/New_York')).toBe('2026-11-01T04:00:00.000Z')
    expect(paramValue(end, 'datetime', 'America/New_York')).toBe('2026-11-02T04:59:59.999999Z')
    expect(paramValue({ ...end, text: '2026-11-01T10:30' }, 'datetime', 'UTC')).toBe('2026-11-01T10:30:59.999999Z')
    expect(paramValue({ ...start, text: '2026-11-01T10:30' }, 'datetime', 'Asia/Kolkata')).toBe('2026-11-01T05:00:00.000Z')
    expect(paramValue({ ...end, text: '2026-11-01T10:30' }, 'date', 'UTC')).toBe('2026-11-01')
    expect(instantOfWall(Date.UTC(2026, 0, 1), 'Europe/Madrid')).toBe(Date.parse('2025-12-31T23:00:00Z'))
  })

  it('what cannot be used is named and reaches no query', () => {
    const inverted = { 'since~until::from': '2026-02-01', 'since~until::to': '2026-01-01' }
    expect(problemOf(period, inverted, clock)).toBe('inverted')
    expect(appliedValues(filters, inverted, clock).size).toBe(0)
    expect(problemOf(amount, { min: '12a' }, clock)).toBe('not_a_number')
    expect(appliedValues(filters, { min: '12a' }, clock).size).toBe(0)
    expect(problemOf(period, { 'since~until::from': '2026-02-01T10:00', 'since~until::to': '2026-02-01' }, clock)).toBeNull()
  })

  it('a number is written with the language\'s decimal separator and digits, and travels with a dot', () => {
    const typed = (text: string, language: string) => {
      const here = { ...clock, language }
      return problemOf(amount, { min: text }, here) ?? appliedValues(filters, { min: text }, here).get('min')?.text
    }
    for (const language of ['es', 'ru']) expect(typed('1,5', language)).toBe('1.5')
    expect(typed('-0,25', 'es')).toBe('-0.25')
    expect(typed('1.5', 'es')).toBe('1.5')
    expect(typed('1,5', 'en')).toBe('not_a_number')
    expect(typed('1.234,5', 'es')).toBe('not_a_number')
    expect(typed('١٫٥', 'ar')).toBe('1.5')
    expect(typed('१.५', 'hi')).toBe('1.5')
    expect(typed('12a', 'es')).toBe('not_a_number')
  })

  it('a single separator that could be a thousands separator is not guessed', () => {
    const typed = (text: string, language: string, f: ReportFilter = amount) => {
      const here = { ...clock, language }
      return problemOf(f, { min: text }, here) ?? appliedValues([f], { min: text }, here).get('min')?.text
    }
    for (const language of ['es', 'ru']) {
      for (const text of ['1,234', '-12,500', '+1,234', '999,000', '1.234', '-12.500', '١,٢٣٤']) expect(typed(text, language)).toBe('not_a_number')
      // No thousands group is written like this: it is a decimal.
      expect(typed('0,125', language)).toBe('0.125')
      expect(typed('1234,567', language)).toBe('1234.567')
      expect(typed('1,2345', language)).toBe('1.2345')
      expect(typed('1,23', language)).toBe('1.23')
    }
    for (const language of ['en', 'hi', 'zh-CN', 'es-MX']) {
      expect(typed('1.234', language)).toBe('1.234')
      expect(typed('1,234', language)).toBe('not_a_number')
    }
    expect(typed('١٫٢٣٤', 'ar')).toBe('1.234')
    // What the report declares is not ambiguous: it always goes with a dot.
    expect(typed('1.234', 'es', { ...amount, default: 1.234 } as ReportFilter)).toBe('1.234')
  })

  it('a badly declared bar is named', () => {
    const declared = new Set(['since', 'until', 'region', 'min', 'paid'])
    expect(filtersProblem(filters, declared)).toBeNull()
    expect(filtersProblem([region, { ...amount, param: 'region' } as ReportFilter], declared)).toBe('filters.param: region ×2')
    expect(filtersProblem([{ ...region, param: 'nobody' } as ReportFilter], declared)).toBe('filters.param: nobody')
    // With a query that is not known, it cannot be told whether any filter is superfluous.
    expect(filtersProblem([{ ...region, param: 'nobody' } as ReportFilter], null)).toBeNull()
    expect(filtersProblem([{ type: 'choice', label: 'x', param: 'region' }], declared)).toBe('filters.choices: region')
    expect(filtersProblem([{ type: 'period', label: 'x', from: 'since', presets: ['next_week' as never] }], declared)).toBe('filters.presets: next_week')
    expect(filtersProblem([{ type: 'slider' as never, label: 'x', param: 'region' }], declared)).toBe('filters.type: slider')
  })
})

describe('grouped view', () => {
  const rows = [
    { zone: 'North', seller: 'Ana', amount: '100.00', day: '2026-01-02' },
    { zone: 'North', seller: 'Bob', amount: '50.00', day: '2026-01-05' },
    { zone: 'South', seller: 'Ana', amount: '500.00', day: '2026-02-01' },
    { zone: null, seller: 'Eva', amount: null, day: null },
  ]
  const def: GroupedDeclaration = { query: 'q', title: 'x', group_by: ['zone', 'seller'], columns: [{ column: 'amount', aggregate: 'sum' }, { column: 'day', aggregate: 'max' }] }
  const ctx = { timeZone: 'UTC', compare: keyComparer('en'), types: new Map([['amount', 'decimal' as const], ['day', 'date' as const]]) }

  it('sums each level and the total; with no values it does not invent a zero, and the maximum of a date is the date', () => {
    const tree = groupTree(def, rows, ctx, null)
    expect(tree.nodes.map((n) => [n.path[0], n.count, n.values.amount, n.values.day])).toEqual([
      ['North', 2, 150, '2026-01-05'],
      ['South', 1, 500, '2026-02-01'],
      [null, 1, null, null],
    ])
    expect(tree.nodes[0]!.children.map((n) => [n.path, n.values.amount])).toEqual([[['North', 'Ana'], 100], [['North', 'Bob'], 50]])
    expect(tree.totals).toEqual({ amount: 650, day: '2026-02-01' })
    expect(tree.count).toBe(4)
  })

  it('sorts by an aggregate or by the key of its level, in both directions', () => {
    const order = (column: string, dir: 1 | -1) => groupTree(def, rows, ctx, { column, dir }).nodes.map((n) => n.path[0])
    expect(order('amount', 1)).toEqual(['North', 'South', null])
    expect(order('amount', -1)).toEqual([null, 'South', 'North'])
    expect(order('zone', -1)).toEqual([null, 'South', 'North'])
    // By the second level, the first stays in its order.
    const tree = groupTree(def, rows, ctx, { column: 'seller', dir: -1 })
    expect(tree.nodes[0]!.children.map((n) => n.path[1])).toEqual(['Bob', 'Ana'])
  })

  it('groups a date by month and the detail rows follow the order', () => {
    const tree = groupTree({ ...def, group_by: ['day'], granularity: { day: 'month' }, columns: [{ column: 'amount', aggregate: 'sum' }, { column: 'seller' }] }, rows, ctx, { column: 'seller', dir: -1 })
    expect(tree.nodes.map((n) => n.path[0])).toEqual(['2026-01-01', '2026-02-01', null])
    expect(tree.nodes[0]!.rows.map((r) => r.seller)).toEqual(['Bob', 'Ana'])
  })

  it('what is open shows its children, and the limit applies only to detail rows', () => {
    const tree = groupTree(def, rows, ctx, null)
    const open = new Set([nodeId(['North']), nodeId(['North', 'Ana']), nodeId(['North', 'Bob'])])
    const flat = flatten({ ...def, limit: 1 }, tree.nodes, (_n, id) => open.has(id))
    expect(flat.rows.map((r) => (r.kind === 'row' ? 'row' : r.node.path.at(-1)))).toEqual(['North', 'Ana', 'row', 'Bob', 'South', null])
    expect([flat.detail, flat.hidden]).toEqual([1, 1])
    expect(flatten({ ...def, detail: false }, tree.nodes, () => true).rows.every((r) => r.kind === 'group')).toBe(true)
  })

  it.each([
    [{ group_by: [] }, 'group_by: [] (1–5)'],
    [{ group_by: ['a', 'b', 'c', 'd', 'e', 'f'] }, 'group_by'],
    [{ columns: [] }, 'columns: []'],
    [{ limit: 5001 }, 'limit: 5001 (1–5000)'],
    [{ granularity: { amount: 'day' as const } }, 'granularity: amount'],
    [{ columns: [{ column: 'amount', band: 'Sales' }] }, 'band: Sales'],
    [{ order: '-nothing' }, 'order: -nothing'],
  ])('an out-of-range declaration is named (%j)', (patch, detail) => {
    expect(() => groupTree({ ...def, ...patch }, rows, ctx, null)).toThrow(detail)
  })

  it('compares numbers by value and empty goes after', () => {
    const c = keyComparer('es')
    expect(Math.sign(compareCells('9', '1a', c))).toBe(-1)
    // A single order, however they come in: "less than" chains also between numbers with spaces and texts.
    const cells = [' 9', '10', '8 ', ' ', '1a', 'x', '2026-01-01', 7, '-3', true, null]
    for (const a of cells) for (const b of cells) for (const d of cells) {
      if (compareCells(a, b, c) < 0 && compareCells(b, d, c) < 0) expect([a, b, d, Math.sign(compareCells(a, d, c))]).toEqual([a, b, d, -1])
    }
    expect(['10', '9', null, 'b', 'a'].sort((a, b) => compareCells(a, b, c))).toEqual(['9', '10', 'a', 'b', null])
  })
})

describe('highlight', () => {
  const chart = { x: 'region', series: [{ y: 'amount' }] }
  it('by the key of x, or by the value of a series; the first rule that matches wins', () => {
    const tones = (rules: Parameters<typeof chartMarks>[0]) => chartMarks(rules, chart, ['North', 'South', null], [150, 60, null], 'amount').map((m) => m?.tone)
    expect(tones([{ equals: 'South' }])).toEqual([undefined, 'bad', undefined])
    expect(tones([{ column: 'amount', greater_than: 100, tone: 'good' }, { equals: 'North', tone: 'warn' }])).toEqual(['good', undefined, undefined])
    expect(tones([{ equals: 'Nowhere' }])).toEqual([undefined, undefined, undefined])
    expect(chartMarks([{ equals: 2026 }], chart, ['2026'], [1], 'amount')[0]?.tone).toBe('bad')
    expect(chartMarks(undefined, chart, ['a'], [1], 'amount')).toEqual([])
  })
  it('a rule with no condition, or with a tone or column that does not exist, is named', () => {
    expect(() => chartMarks([{ tone: 'good' }], chart, [], [], 'amount')).toThrow('highlight: region (equals, greater_than, less_than)')
    expect(() => chartMarks([{ equals: 1, tone: 'blue' as never }], chart, [], [], 'amount')).toThrow('highlight.tone: blue')
    expect(() => chartMarks([{ equals: 1, column: 'cost' }], chart, [], [], 'amount')).toThrow('highlight.column: cost')
  })
  it('in a table, by cell or by whole row', () => {
    const m = rowMarks([{ column: 'late', equals: true, row: true, tone: 'warn' }, { column: 'amount', less_than: 0 }], { late: true, amount: '-3.00' })
    expect(m.row?.tone).toBe('warn')
    expect([...m.cells].map(([c, x]) => [c, x.tone])).toEqual([['late', 'warn'], ['amount', 'bad']])
    expect(rowMarks([{ column: 'amount', greater_than: 1 }], { amount: null }).cells.size).toBe(0)
  })
})

describe('zoom', () => {
  it('zooms in and out without overflowing, around where it is asked', () => {
    expect(scaled({ from: 0, to: 12, total: 12 }, 0.5)).toEqual([3, 9])
    expect(scaled({ from: 0, to: 12, total: 12 }, 0.5, 1)).toEqual([6, 12])
    expect(scaled({ from: 3, to: 9, total: 12 }, 2)).toEqual([0, 12])
    expect(scaled({ from: 5, to: 6, total: 12 }, 0.5)).toEqual([5, 6])
    expect(scaledWindow({ x: [0, 10], y: [0, 100] }, 0.5, { x: 0, y: 1 })).toEqual({ x: [0, 5], y: [50, 100] })
  })
  it('what is dragged becomes the categories it touches, counted from the visible range', () => {
    const calls: number[][] = []
    const zoom: RangeZoom = { from: 2, to: 6, total: 10, zoomed: true, set: (a, b) => calls.push([a, b]), reset: () => undefined }
    brushOf(zoom, 'x', { x0: 0, y0: 0, x1: 1, y1: 1 })!.onBrush({ x: [0.3, 0.6], y: [0, 1] })
    expect(calls).toEqual([[3, 5]])
    expect(brushOf({ ...zoom, from: 0, to: 1, total: 1 }, 'x', { x0: 0, y0: 0, x1: 1, y1: 1 })).toBeUndefined()
  })
})
