import { aggregate, compareValues, DEFAULT_CONTEXT, groupBy, keyOf, parseOrder, REPORT_MAX_ROWS, toNumber, wallMs, type Row, type ShapeContext } from './data'
import type { Aggregate, ChartColor, Granularity, Series, WaterfallStep } from './types'

// What each chart type computes from the rows of its query, in pure functions (no React): the same meaning as the
// equivalent calculation in SQL, done here over the rows the query already returned under the viewer's permission. Each
// signal (zero total, null goal, non-numeric…) is returned so it can be reported, never hidden behind an invented number.

export const DEFAULT_LIMIT = 1000
export const SANKEY_DEFAULT_LIMIT = 100
export const BOX_MAX = 50
export const OUTLIERS_MAX = 100
export const BINS_MAX = 100
export const BINS_AUTO_MAX = 50
export const CALENDAR_YEARS_MAX = 2

/** A declared numeric option: an integer (if required) and within its range, or an error that names it on its card. */
export function checkedOption(name: string, value: number | undefined, min: number, max: number, integer = true): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isInteger(value)) || value < min || value > max) {
    throw new ChartShapeError('invalid_option', `${name}: ${String(value)} (${min}–${max})`)
  }
  return value
}

/** The declared `limit`, or `fallback`, never over what the app allows (`max`). */
export const limitOf = (limit: number | undefined, max = REPORT_MAX_ROWS, fallback = DEFAULT_LIMIT) => checkedOption('limit', limit, 1, max) ?? Math.min(fallback, max)
const agg = (s: { aggregate?: Aggregate } | undefined): Aggregate => s?.aggregate ?? 'sum'

// ——— By category: bar, horizontal_bar, line, area, radar, pie, donut, funnel, combo ———

export interface CategoryData {
  keys: Array<string | null>
  /** One array per series, one value per key. */
  values: Array<Array<number | null>>
  /** There were more categories than `limit`. */
  truncated: boolean
}

export interface CategoryInput {
  type: string
  x: string
  series: Series[]
  granularity?: Granularity
  order?: string
  limit?: number
}

const SLICES = new Set(['pie', 'donut', 'funnel'])

/** One row per `x` value (or per its hour, day or month) and one aggregate per series; in the declared order and with the declared limit. */
export function categories(chart: CategoryInput, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): CategoryData {
  const compareKeys = ctx.compare
  const groups = groupBy(rows, (row) => keyOf(row[chart.x], chart.granularity, ctx.timeZone))
  const entries = [...groups.entries()].map(([key, list]) => ({ key, values: chart.series.map((s) => aggregate(list, s.y, agg(s))) }))
  const order = parseOrder(chart.order)
  if (order && order.column !== chart.x) {
    const j = chart.series.findIndex((s) => s.y === order.column)
    if (j < 0) throw new ChartShapeError('order_column', order.column)
    entries.sort((a, b) => compareValues(a.values[j]!, b.values[j]!, order.dir) || compareKeys(a.key, b.key))
  } else if (order) {
    entries.sort((a, b) => order.dir * compareKeys(a.key, b.key) || 0)
  } else if (SLICES.has(chart.type) && !chart.granularity) {
    // Pie, donut and funnel, from largest to smallest (the funnel needs it to descend); with granularity, chronological.
    entries.sort((a, b) => compareValues(a.values[0]!, b.values[0]!, -1) || compareKeys(a.key, b.key))
  } else {
    entries.sort((a, b) => compareKeys(a.key, b.key))
  }
  const limit = limitOf(chart.limit, ctx.maxRows)
  const kept = entries.slice(0, limit)
  return {
    keys: kept.map((e) => e.key),
    values: chart.series.map((_, j) => kept.map((e) => e.values[j] ?? null)),
    truncated: entries.length > limit,
  }
}

export type PercentSignal = 'non_numeric' | 'negative' | 'zero_total' | null

/** Stacked to 100 %: the percentage of each series over the total of its category, or the signal of why there is none. */
export function percentStack(data: CategoryData): { values: Array<Array<number | null>>; signals: PercentSignal[] } {
  const signals: PercentSignal[] = []
  const values = data.values.map(() => [] as Array<number | null>)
  data.keys.forEach((_, i) => {
    const column = data.values.map((s) => s[i] ?? null)
    const nonNumeric = column.some((v) => v !== null && !Number.isFinite(v))
    const negative = column.some((v) => v !== null && v < 0)
    const total = column.reduce<number>((sum, v) => sum + Math.abs(v ?? 0), 0)
    const signal: PercentSignal = nonNumeric ? 'non_numeric' : negative ? 'negative' : total === 0 ? 'zero_total' : null
    signals.push(signal)
    column.forEach((v, j) => values[j]!.push(signal ? null : (100 * (v ?? 0)) / total))
  })
  return { values, signals }
}

// ——— Waterfall ———

export interface WaterfallStepData {
  label: string | null
  kind: 'data' | 'total' | 'outside'
  value: number | null
  /** From where to where the bar goes; `null` if a non-numeric step broke the running total. */
  from: number | null
  to: number | null
  /** Data step with no rows: it stays on the axis. */
  empty: boolean
  nonNumeric: boolean
}

/**
 * From one amount to another step by step: the `steps` in their order; a total is worth the running total of what
 * precedes it (it is not a row); whatever is not in the steps, the empty `x` included, goes in a single "outside the
 * steps" step after the last data step.
 */
export function waterfall(chart: { x: string; steps: WaterfallStep[]; series: Series[] }, rows: Row[]): WaterfallStepData[] {
  const s = chart.series[0]
  const groups = groupBy(rows, (row) => keyOf(row[chart.x]))
  const isTotal = (step: WaterfallStep): step is { total: string } => typeof step === 'object' && step !== null
  const dataLabels = new Set(chart.steps.filter((p) => !isTotal(p)).map(String))
  const steps: Array<{ label: string | null; kind: WaterfallStepData['kind']; value: number | null; empty: boolean }> = []
  let lastData = -1
  for (const step of chart.steps) {
    if (isTotal(step)) steps.push({ label: step.total, kind: 'total', value: null, empty: false })
    else {
      const list = groups.get(String(step))
      steps.push({ label: String(step), kind: 'data', value: list ? aggregate(list, s?.y ?? '', agg(s)) : null, empty: !list })
      lastData = steps.length - 1
    }
  }
  const outside = [...groups.entries()].filter(([k]) => k === null || !dataLabels.has(k)).flatMap(([, list]) => list)
  if (outside.length > 0) steps.splice(lastData + 1, 0, { label: null, kind: 'outside', value: aggregate(outside, s?.y ?? '', agg(s)), empty: false })
  let running = 0
  let broken = false
  return steps.map((step) => {
    const nonNumeric = step.value !== null && !Number.isFinite(step.value)
    if (nonNumeric) broken = true
    if (step.kind === 'total') {
      return { ...step, value: broken ? null : running, from: broken ? null : 0, to: broken ? null : running, nonNumeric: false }
    }
    const from = running
    running += step.value !== null && Number.isFinite(step.value) ? step.value : 0
    return { ...step, from: broken ? null : from, to: broken ? null : running, nonNumeric }
  })
}

// ——— Pareto ———

export interface ParetoData {
  bars: Array<{ key: string | null; value: number | null; others: boolean; count: number; nonNumeric: boolean }>
  /** Cumulative % over the total of all; `null` in all of them with a zero total or any non-numeric value. */
  cumulative: Array<number | null>
  signal: 'non_numeric' | 'zero_total' | null
  negatives: boolean
}

/** From largest to smallest, the `limit` largest and the rest in an "Others" bar; the last point reaches 100 %. */
export function pareto(chart: { x: string; series: Series[]; granularity?: Granularity; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): ParetoData {
  const compareKeys = ctx.compare
  const s = chart.series[0]
  const groups = [...groupBy(rows, (row) => keyOf(row[chart.x], chart.granularity, ctx.timeZone)).entries()].map(([key, list]) => {
    const value = aggregate(list, s?.y ?? '', agg(s))
    return { key, value, nonNumeric: value !== null && !Number.isFinite(value) }
  })
  groups.sort((a, b) => Number(b.nonNumeric) - Number(a.nonNumeric) || compareValues(a.value, b.value, -1) || compareKeys(a.key, b.key))
  const limit = limitOf(chart.limit, ctx.maxRows)
  const bars: ParetoData['bars'] = groups.slice(0, limit).map((g) => ({ ...g, others: false, count: 1 }))
  const rest = groups.slice(limit)
  if (rest.length > 0) {
    const numeric = rest.filter((g) => g.value !== null)
    bars.push({
      key: null,
      value: numeric.length ? numeric.reduce((sum, g) => sum + (g.value ?? 0), 0) : null,
      others: true,
      count: rest.length,
      nonNumeric: rest.some((g) => g.nonNumeric),
    })
  }
  const nonNumeric = bars.some((b) => b.nonNumeric)
  const total = bars.reduce((sum, b) => sum + (b.value ?? 0), 0)
  const signal = nonNumeric ? 'non_numeric' : total === 0 ? 'zero_total' : null
  let running = 0
  const cumulative = bars.map((b) => {
    running += b.value ?? 0
    return signal ? null : (100 * running) / total
  })
  return { bars, cumulative, signal, negatives: bars.some((b) => (b.value ?? 0) < 0) }
}

// ——— Goal versus actual ———

export type GoalSignal = 'non_numeric' | 'goal_null' | 'goal_zero' | 'goal_negative' | 'no_actual' | null
export type GoalTone = 'good' | 'warn' | 'bad' | 'none'

export interface GoalRow {
  key: string | null
  actual: number | null
  goal: number | null
  /** Progress as a % of the goal, or `null` with its signal. */
  progress: number | null
  signal: GoalSignal
  tone: GoalTone
}

/** Green from 100 %; amber from the first band; red below. Without bands, green or red. */
export function goalTone(progress: number | null, bands: number[] = []): GoalTone {
  if (progress === null) return 'none'
  if (progress >= 100) return 'good'
  return bands.length > 0 && progress >= bands[0]! ? 'warn' : 'bad'
}

export function goal(
  chart: { x: string; series: Series[]; goal: { column: string; aggregate: Aggregate }; bands?: number[]; order?: string; limit?: number },
  rows: Row[],
  ctx: ShapeContext = DEFAULT_CONTEXT,
): { rows: GoalRow[]; truncated: boolean } {
  const compareKeys = ctx.compare
  const s = chart.series[0]
  const out: GoalRow[] = [...groupBy(rows, (row) => keyOf(row[chart.x])).entries()].map(([key, list]) => {
    const actual = aggregate(list, s?.y ?? '', agg(s))
    const target = aggregate(list, chart.goal.column, chart.goal.aggregate)
    const odd = (v: number | null) => v !== null && !Number.isFinite(v)
    const signal: GoalSignal = odd(actual) || odd(target)
      ? 'non_numeric'
      : target === null ? 'goal_null' : target === 0 ? 'goal_zero' : target < 0 ? 'goal_negative' : actual === null ? 'no_actual' : null
    const progress = signal ? null : (100 * actual!) / target!
    return { key, actual, goal: target, progress, signal, tone: goalTone(progress, chart.bands) }
  })
  const order = parseOrder(chart.order)
  if (order && order.column !== chart.x) {
    if (order.column !== s?.y) throw new ChartShapeError('order_column', order.column)
    out.sort((a, b) => compareValues(a.actual, b.actual, order.dir) || compareKeys(a.key, b.key))
  } else out.sort((a, b) => (order?.dir ?? 1) * compareKeys(a.key, b.key))
  const limit = limitOf(chart.limit, ctx.maxRows)
  return { rows: out.slice(0, limit), truncated: out.length > limit }
}

// ——— Histogram ———

export interface HistogramData {
  bins: Array<{ from: number; to: number; count: number; closed: boolean }>
  nulls: number
  nonNumeric: number
  /** The declared width gave more than 100 bins and was widened. */
  widened: boolean
}

/** The round unit (1, 2 or 5 × 10ᵏ) closest to `cell`, like R's `pretty()`. */
export function prettyUnit(cell: number): number {
  if (!(cell > 0)) return 0
  const u = 10 ** Math.floor(Math.log10(cell))
  if (2 * u - cell < 1.5 * (cell - u)) {
    if (5 * u - cell < 2.75 * (cell - 2 * u)) return 10 * u - cell < 1.5 * (cell - 5 * u) ? 10 * u : 5 * u
    return 2 * u
  }
  return u
}

/** Bins [from, to), the last one closed at the maximum: equal `bins`, `width` aligned to its multiples, or Sturges. */
export function histogram(chart: { series: Series[]; bins?: number; width?: number }, rows: Row[], integerColumn = false): HistogramData {
  const column = chart.series[0]?.y ?? ''
  let nulls = 0
  let nonNumeric = 0
  const values: number[] = []
  for (const row of rows) {
    const n = toNumber(row[column])
    if (n === null) nulls += 1
    else if (!Number.isFinite(n)) nonNumeric += 1
    else values.push(n)
  }
  if (values.length === 0) return { bins: [], nulls, nonNumeric, widened: false }
  const min = Math.min(...values)
  const max = Math.max(...values)
  let thresholds: number[]
  let widened = false
  if (chart.bins !== undefined) {
    const k = checkedOption('bins', chart.bins, 2, BINS_MAX)!
    const w = (max - min) / k
    thresholds = w > 0 ? Array.from({ length: k }, (_, i) => min + i * w) : [min]
  } else {
    let w: number
    let cap = BINS_MAX
    if (chart.width !== undefined) w = checkedOption('width', chart.width, Number.MIN_VALUE, Number.MAX_VALUE, false)!
    else {
      cap = BINS_AUTO_MAX
      const cell = (max - min) / (Math.ceil(Math.log2(Math.max(values.length, 1))) + 1)
      w = max === min ? 0 : integerColumn ? Math.max(prettyUnit(cell), 1) : prettyUnit(cell)
    }
    if (w > 0) {
      const origin = Math.floor(min / w) * w
      let count = Math.max(Math.ceil((max - origin) / w), 1)
      if (count > cap) {
        w = w * Math.ceil(count / (cap - 2))
        widened = chart.width !== undefined
        count = Math.max(Math.ceil((max - Math.floor(min / w) * w) / w), 1)
      }
      const start = Math.floor(min / w) * w
      thresholds = []
      for (let i = 0; i <= count; i += 1) {
        const u = round(start + i * w)
        if (i === 0) thresholds.push(Math.min(u, min))
        else if (u < max && u !== thresholds[thresholds.length - 1]) thresholds.push(u)
      }
    } else thresholds = [min]
  }
  const bins = thresholds.map((from, i) => ({ from, to: i < thresholds.length - 1 ? thresholds[i + 1]! : max, count: 0, closed: i === thresholds.length - 1 }))
  for (const v of values) {
    let i = bins.length - 1
    while (i > 0 && v < bins[i]!.from) i -= 1
    bins[i]!.count += 1
  }
  return { bins, nulls, nonNumeric, widened }
}

/** Removes floating-point noise from a threshold (0.30000000000000004 → 0.3). */
const round = (n: number) => Number(n.toPrecision(12))

// ——— Box ———

export interface BoxData {
  key: string | null
  n: number
  nulls: number
  nonNumeric: number
  min: number
  q1: number
  median: number
  q3: number
  max: number
  /** Whiskers: the last data point within 1.5 times the interquartile range. */
  low: number
  high: number
  /** Up to 100, the farthest first. */
  outliers: number[]
  outliersBelow: number
  outliersAbove: number
}

/** The `p` quantile of sorted values, with linear interpolation (type 7). */
export function quantile(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p
  const lo = Math.floor(h)
  const hi = Math.ceil(h)
  return sorted[lo]! + (h - lo) * (sorted[hi]! - sorted[lo]!)
}

export function boxes(chart: { x?: string; series: Series[]; order?: string; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): { boxes: BoxData[]; truncated: boolean } {
  const compareKeys = ctx.compare
  const column = chart.series[0]?.y ?? ''
  const groups = chart.x ? groupBy(rows, (row) => keyOf(row[chart.x!])) : new Map<string | null, Row[]>([[null, rows]])
  const dir = chart.order?.startsWith('-') ? -1 : 1
  const keys = [...groups.keys()].sort((a, b) => dir * compareKeys(a, b))
  const limit = limitOf(chart.limit, BOX_MAX, BOX_MAX)
  const out: BoxData[] = []
  for (const key of keys.slice(0, limit)) {
    const list = groups.get(key)!
    let nulls = 0
    let nonNumeric = 0
    const values: number[] = []
    for (const row of list) {
      const n = toNumber(row[column])
      if (n === null) nulls += 1
      else if (!Number.isFinite(n)) nonNumeric += 1
      else values.push(n)
    }
    values.sort((a, b) => a - b)
    if (values.length === 0) {
      out.push({ key, n: 0, nulls, nonNumeric, min: Number.NaN, q1: Number.NaN, median: Number.NaN, q3: Number.NaN, max: Number.NaN, low: Number.NaN, high: Number.NaN, outliers: [], outliersBelow: 0, outliersAbove: 0 })
      continue
    }
    const [q1, median, q3] = [quantile(values, 0.25), quantile(values, 0.5), quantile(values, 0.75)]
    const lowFence = q1 - 1.5 * (q3 - q1)
    const highFence = q3 + 1.5 * (q3 - q1)
    const inside = values.filter((v) => v >= lowFence && v <= highFence)
    const outliers = values.filter((v) => v < lowFence || v > highFence)
    const far = (v: number) => Math.max(lowFence - v, v - highFence)
    out.push({
      key,
      n: values.length,
      nulls,
      nonNumeric,
      min: values[0]!,
      q1,
      median,
      q3,
      max: values[values.length - 1]!,
      low: inside[0] ?? q1,
      high: inside[inside.length - 1] ?? q3,
      outliers: [...outliers].sort((a, b) => far(b) - far(a) || a - b).slice(0, OUTLIERS_MAX),
      outliersBelow: outliers.filter((v) => v < lowFence).length,
      outliersAbove: outliers.filter((v) => v > highFence).length,
    })
  }
  return { boxes: out, truncated: keys.length > limit }
}

// ——— Heat map ———

export interface HeatmapData {
  xs: Array<string | null>
  ys: Array<string | null>
  cells: Array<{ x: number; y: number; value: number | null }>
  min: number
  max: number
  truncated: boolean
}

export function heatmap(chart: { x: string; y2: string; series: Series[]; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): HeatmapData {
  const compareKeys = ctx.compare
  const s = chart.series[0]
  const groups = [...groupBy(rows, (row) => JSON.stringify([keyOf(row[chart.x]), keyOf(row[chart.y2])])).entries()].map(([k, list]) => {
    const [x, y] = JSON.parse(k!) as [string | null, string | null]
    return { x, y, value: aggregate(list, s?.y ?? '', agg(s)) }
  })
  groups.sort((a, b) => compareKeys(a.x, b.x) || compareKeys(a.y, b.y))
  const limit = limitOf(chart.limit, ctx.maxRows)
  const kept = groups.slice(0, limit)
  const xs = [...new Set(kept.map((g) => g.x))].sort(compareKeys)
  const ys = [...new Set(kept.map((g) => g.y))].sort(compareKeys)
  const finite = kept.map((g) => g.value).filter((v): v is number => v !== null && Number.isFinite(v))
  return {
    xs,
    ys,
    cells: kept.map((g) => ({ x: xs.indexOf(g.x), y: ys.indexOf(g.y), value: g.value })),
    min: finite.length ? Math.min(...finite) : 0,
    max: finite.length ? Math.max(...finite) : 0,
    truncated: groups.length > limit,
  }
}

// ——— Scatter ———

export function scatter(chart: { x: string; series: Series[]; order?: string; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): { points: Array<Array<[number, number, Row]>>; truncated: boolean } {
  let list = rows
  const order = parseOrder(chart.order)
  if (order) list = [...rows].sort((a, b) => compareValues(toNumber(a[order.column]), toNumber(b[order.column]), order.dir))
  const limit = limitOf(chart.limit, ctx.maxRows)
  const kept = list.slice(0, limit)
  const points = chart.series.map((s) => {
    const out: Array<[number, number, Row]> = []
    for (const row of kept) {
      const x = toNumber(row[chart.x])
      const y = toNumber(row[s.y])
      if (x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y)) out.push([x, y, row])
    }
    return out
  })
  return { points, truncated: list.length > limit }
}

// ——— Sankey ———

export type SankeySignal = 'source_null' | 'target_null' | 'non_numeric' | 'value_null' | 'not_positive' | 'self_loop' | 'cycle' | null

export interface SankeyLink {
  source: string | null
  target: string | null
  value: number | null
  signal: SankeySignal
}

export interface SankeyData {
  nodes: Array<{ name: string; layer: number; value: number }>
  /** Those that are drawn: no signal, no cycles. */
  links: Array<{ source: string; target: string; value: number }>
  /** Those that are not drawn, with the reason. */
  skipped: SankeyLink[]
  truncated: boolean
}

/** Source → target pairs in a single node space; whatever would close a cycle is not drawn and is named. */
export function sankey(chart: { source: string; target: string; series: Series[]; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): SankeyData {
  const compareKeys = ctx.compare
  const s = chart.series[0]
  const pairs: SankeyLink[] = [...groupBy(rows, (row) => JSON.stringify([keyOf(row[chart.source]), keyOf(row[chart.target])])).entries()].map(([k, list]) => {
    const [source, target] = JSON.parse(k!) as [string | null, string | null]
    const value = aggregate(list, s?.y ?? '', agg(s))
    const signal: SankeySignal = source === null ? 'source_null'
      : target === null ? 'target_null'
        : value !== null && !Number.isFinite(value) ? 'non_numeric'
          : value === null ? 'value_null'
            : value <= 0 ? 'not_positive'
              : source === target ? 'self_loop' : null
    return { source, target, value, signal }
  })
  pairs.sort((a, b) => Number(b.signal === 'non_numeric') - Number(a.signal === 'non_numeric')
    || compareValues(a.value, b.value, -1) || compareKeys(a.source, b.source) || compareKeys(a.target, b.target))
  const limit = limitOf(chart.limit, ctx.maxRows, SANKEY_DEFAULT_LIMIT)
  const kept = pairs.slice(0, limit)
  const links: SankeyData['links'] = []
  const skipped: SankeyLink[] = []
  const out = new Map<string, Set<string>>()
  const reaches = (from: string, to: string): boolean => {
    const seen = new Set<string>()
    const stack = [from]
    while (stack.length) {
      const n = stack.pop()!
      if (n === to) return true
      if (seen.has(n)) continue
      seen.add(n)
      for (const next of out.get(n) ?? []) stack.push(next)
    }
    return false
  }
  for (const p of kept) {
    if (p.signal) {
      skipped.push(p)
      continue
    }
    if (reaches(p.target!, p.source!)) {
      skipped.push({ ...p, signal: 'cycle' })
      continue
    }
    links.push({ source: p.source!, target: p.target!, value: p.value! })
    if (!out.has(p.source!)) out.set(p.source!, new Set())
    out.get(p.source!)!.add(p.target!)
  }
  // Layers: the longest path from a node with no inputs.
  const names = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  const layer = new Map<string, number>(names.map((n) => [n, 0]))
  for (let pass = 0; pass < names.length; pass += 1) {
    let changed = false
    for (const l of links) {
      const next = layer.get(l.source)! + 1
      if (next > layer.get(l.target)!) {
        layer.set(l.target, next)
        changed = true
      }
    }
    if (!changed) break
  }
  const nodes = names.map((name) => {
    const inflow = links.filter((l) => l.target === name).reduce((sum, l) => sum + l.value, 0)
    const outflow = links.filter((l) => l.source === name).reduce((sum, l) => sum + l.value, 0)
    return { name, layer: layer.get(name)!, value: Math.max(inflow, outflow) }
  })
  return { nodes, links, skipped, truncated: pairs.length > limit }
}

// ——— Treemap ———

export interface TreeNode {
  /** The path from the root: `[x]`, `[x, level1]`… */
  path: Array<string | null>
  value: number
  children: TreeNode[]
}

export interface TreemapData {
  root: TreeNode
  /** Leaves with no area: negative, empty or non-numeric. */
  withoutArea: number
  truncated: boolean
}

export function treemap(chart: { x: string; levels: string[]; series: Series[]; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): TreemapData {
  const compareKeys = ctx.compare
  const s = chart.series[0]
  const columns = [chart.x, ...chart.levels]
  const leaves = [...groupBy(rows, (row) => JSON.stringify(columns.map((c) => keyOf(row[c])))).entries()].map(([k, list]) => ({
    path: JSON.parse(k!) as Array<string | null>,
    value: aggregate(list, s?.y ?? '', agg(s)),
  }))
  const bad = (v: number | null) => v === null || !Number.isFinite(v) || v < 0
  leaves.sort((a, b) => Number(b.value !== null && !Number.isFinite(b.value)) - Number(a.value !== null && !Number.isFinite(a.value)) || compareValues(a.value, b.value, -1))
  const limit = limitOf(chart.limit, ctx.maxRows)
  const kept = leaves.slice(0, limit)
  const root: TreeNode = { path: [], value: 0, children: [] }
  for (const leaf of kept) {
    const area = bad(leaf.value) ? 0 : leaf.value!
    let node = root
    node.value += area
    leaf.path.forEach((part, depth) => {
      let child = node.children.find((c) => c.path[depth] === part)
      if (!child) {
        child = { path: leaf.path.slice(0, depth + 1), value: 0, children: [] }
        node.children.push(child)
      }
      child.value += area
      node = child
    })
  }
  const sortTree = (n: TreeNode) => {
    n.children.sort((a, b) => b.value - a.value || compareKeys(a.path.at(-1) ?? null, b.path.at(-1) ?? null))
    n.children.forEach(sortTree)
  }
  sortTree(root)
  return { root, withoutArea: leaves.filter((l) => bad(l.value)).length, truncated: leaves.length > limit }
}

// ——— Calendar ———

export interface CalendarData {
  /** The years shown (up to 2, the most recent), each with its days that have a value. */
  years: number[]
  days: Map<string, { value: number | null; rows: number }>
  min: number
  max: number
  /** Days with a date that could not be drawn (no date or outside 0100–9999). */
  unpaintable: number
  /** There were days in more years than are shown. */
  truncated: boolean
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const isRealDay = (text: string) => {
  const m = DAY.exec(text)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() + 1 === Number(m[2]) && d.getUTCDate() === Number(m[3])
}

/**
 * `2026`, `"2026-03"`, `"2026-Q3"` (or `T3`) or two dates in order → days `[from, to]`; with no period, `null`. A period
 * that is not understood (month 13, quarter 5, a date that does not exist, a reversed range) is an error that the card names.
 */
export function periodRange(period: number | string | [string, string] | undefined): [string, string] | null {
  if (period === undefined) return null
  const bad = () => new ChartShapeError('invalid_option', `period: ${JSON.stringify(period)}`)
  if (Array.isArray(period)) {
    if (period.length !== 2 || !isRealDay(String(period[0])) || !isRealDay(String(period[1])) || period[0] > period[1]) throw bad()
    return [period[0], period[1]]
  }
  const text = String(period)
  let m = /^(\d{4})$/.exec(text)
  if (m) {
    if (Number(m[1]) < 1900 || Number(m[1]) > 2200) throw bad()
    return [`${m[1]}-01-01`, `${m[1]}-12-31`]
  }
  m = /^(\d{4})-(\d{2})$/.exec(text)
  if (m) {
    if (Number(m[2]) < 1 || Number(m[2]) > 12) throw bad()
    const last = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()
    return [`${m[1]}-${m[2]}-01`, `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}`]
  }
  m = /^(\d{4})-[QT]([1-4])$/.exec(text)
  if (m) {
    const q = Number(m[2])
    const first = (q - 1) * 3 + 1
    const lastMonth = first + 2
    const last = new Date(Date.UTC(Number(m[1]), lastMonth, 0)).getUTCDate()
    return [`${m[1]}-${String(first).padStart(2, '0')}-01`, `${m[1]}-${String(lastMonth).padStart(2, '0')}-${String(last).padStart(2, '0')}`]
  }
  throw bad()
}

/** `today` is today's date (`YYYY-MM-DD`) in the viewer's zone: with no data or period, its year is shown. */
export function calendar(chart: { x: string; series: Series[]; period?: number | string | [string, string] }, rows: Row[], today: string, ctx: ShapeContext = DEFAULT_CONTEXT): CalendarData {
  const s = chart.series[0]
  const range = periodRange(chart.period)
  let unpaintable = 0
  const byDay = groupBy(rows, (row) => keyOf(row[chart.x], 'day', ctx.timeZone))
  const days = new Map<string, { value: number | null; rows: number }>()
  for (const [day, list] of byDay) {
    if (day === null || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '0100-01-01' || day > '9999-12-31') {
      unpaintable += list.length
      continue
    }
    if (range && (day < range[0] || day > range[1])) continue
    days.set(day, { value: aggregate(list, s?.y ?? '', agg(s)), rows: list.length })
  }
  let years: number[]
  let truncated = false
  if (range) {
    years = []
    for (let y = Number(range[0].slice(0, 4)); y <= Number(range[1].slice(0, 4)); y += 1) years.push(y)
    truncated = years.length > CALENDAR_YEARS_MAX
    years = years.slice(-CALENDAR_YEARS_MAX)
  } else {
    const present = [...new Set([...days.keys()].map((d) => Number(d.slice(0, 4))))].sort((a, b) => a - b)
    years = present.length ? present.slice(-CALENDAR_YEARS_MAX) : [Number(today.slice(0, 4))]
    truncated = present.length > CALENDAR_YEARS_MAX
  }
  for (const day of [...days.keys()]) if (!years.includes(Number(day.slice(0, 4)))) days.delete(day)
  const finite = [...days.values()].map((d) => d.value).filter((v): v is number => v !== null && Number.isFinite(v))
  return { years, days, min: finite.length ? Math.min(...finite) : 0, max: finite.length ? Math.max(...finite) : 0, unpaintable, truncated }
}

// ——— Gantt ———

export type GanttSignal = 'no_start' | 'start_infinite' | 'no_end' | 'end_infinite' | 'inverted' | null

export interface GanttRow {
  label: string | null
  start: number | null
  end: number | null
  lane: string | null
  category: string | null
  signal: GanttSignal
  row: Row
}

const isInfinite = (v: unknown) => v === 'infinity' || v === '-infinity'

/** One bar per row, by start, end and label; grouped by lane in the order in which each lane first appears. */
/** `start` and `end` are the wall-clock time in the viewer's zone (a date with no time, as it was stored). */
export function gantt(chart: { x: string; from: string; to: string; lane?: string; category?: string; limit?: number }, rows: Row[], ctx: ShapeContext = DEFAULT_CONTEXT): { rows: GanttRow[]; truncated: boolean } {
  const compareKeys = ctx.compare
  const out: GanttRow[] = rows.map((row) => {
    const rawStart = row[chart.from]
    const rawEnd = row[chart.to]
    const start = wallMs(rawStart, ctx.timeZone)
    const end = wallMs(rawEnd, ctx.timeZone)
    const signal: GanttSignal = rawStart === null || rawStart === undefined ? 'no_start'
      : isInfinite(rawStart) ? 'start_infinite'
        : rawEnd === null || rawEnd === undefined ? 'no_end'
          : isInfinite(rawEnd) ? 'end_infinite'
            : start !== null && end !== null && end < start ? 'inverted' : null
    return {
      label: keyOf(row[chart.x]),
      start,
      end,
      lane: chart.lane ? keyOf(row[chart.lane]) : null,
      category: chart.category ? keyOf(row[chart.category]) : null,
      signal,
      row,
    }
  })
  const nullsLast = (a: number | null, b: number | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b)
  out.sort((a, b) => nullsLast(a.start, b.start) || nullsLast(a.end, b.end) || compareKeys(a.label, b.label))
  const limit = limitOf(chart.limit, ctx.maxRows)
  const kept = out.slice(0, limit)
  if (chart.lane) {
    const lanes = [...new Set(kept.map((r) => r.lane))]
    kept.sort((a, b) => lanes.indexOf(a.lane) - lanes.indexOf(b.lane))
  }
  return { rows: kept, truncated: out.length > limit }
}

/** The color of each category: the declared ones, and for the rest one from the palette that is not already taken, if possible. */
export function categoryColors(categories: Array<string | null>, declared: Array<{ value: string; color: ChartColor }> = [], palette: readonly string[]): Map<string | null, string> {
  const named: Record<ChartColor, string> = { teal: palette[0]!, sage: palette[1]!, amber: palette[2]!, terracotta: palette[3]! }
  const out = new Map<string | null, string>()
  for (const d of declared) out.set(d.value, named[d.color])
  const taken = new Set(out.values())
  const free = palette.filter((c) => !taken.has(c))
  let i = 0
  for (const c of categories) {
    if (out.has(c)) continue
    out.set(c, (free.length ? free : palette)[i % (free.length || palette.length)]!)
    i += 1
  }
  return out
}

// ——— Gauge ———

export function gaugeValue(chart: { series: Series[]; min: number; max: number }, rows: Row[]): { value: number | null; ratio: number | null } {
  const s = chart.series[0]
  const value = aggregate(rows, s?.y ?? '', agg(s))
  if (value === null || !Number.isFinite(value) || chart.max === chart.min) return { value, ratio: null }
  return { value, ratio: Math.max(0, Math.min(1, (value - chart.min) / (chart.max - chart.min))) }
}

/** A declaration error that shows on its chart's card, not on the whole report. */
export class ChartShapeError extends Error {
  constructor(readonly rule: string, readonly detail: string) {
    super(`${rule}: ${detail}`)
  }
}
