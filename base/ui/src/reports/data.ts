import type { Aggregate, Granularity } from './types'

// Pure functions over the rows of a query: numbers, aggregates, dates and keys. No React, network, clock or system
// time zone: the time zone and the language's sort order arrive as arguments, so they can be tested in isolation. The
// aggregates treat a null as SQL does (it does not count); a value that cannot be read as a number (NaN,
// ±Infinity, "N/A", "$5.00") makes the result non-numeric, which its card reports; it is never skipped silently.

export type Row = Record<string, unknown>

/** What the shaping functions need to know about the viewer: their time zone and how their language sorts. */
export interface ShapeContext {
  /** IANA zone (`America/Mexico_City`, `Europe/Madrid`…) used to group and draw instants. */
  timeZone: string
  /** Order of two category keys (the group with no value goes last). */
  compare: (a: string | null, b: string | null) => number
  /** The highest `limit` a piece can declare (`report_max_rows` of `app/limits.json`); REPORT_MAX_ROWS if absent. */
  maxRows?: number
}

/** `report_max_rows` when neither the app nor the engine says otherwise. */
export const REPORT_MAX_ROWS = 5000

/**
 * Key ordering: two numbers are compared by value (negatives and decimals too: `-10` before `-3`, `1.25` before
 * `1.5`), numbers go before texts, and texts use the language's sort order (`2` before `10` inside a text); the group
 * with no value goes last.
 */
export function keyComparer(language: string): (a: string | null, b: string | null) => number {
  const collator = new Intl.Collator(language, { numeric: true })
  const asNumber = (key: string) => (NUMERIC.test(key) && Number.isFinite(Number(key)) ? Number(key) : null)
  return (a, b) => {
    if (a === b) return 0
    if (a === null) return 1
    if (b === null) return -1
    const x = asNumber(a)
    const y = asNumber(b)
    if (x !== null && y !== null) return x - y || collator.compare(a, b)
    if (x !== null) return -1
    if (y !== null) return 1
    return collator.compare(a, b)
  }
}

export const DEFAULT_CONTEXT: ShapeContext = { timeZone: 'UTC', compare: keyComparer('en') }

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

/**
 * The number of a query value: decimals and large integers arrive as text. `null` only if there is no value; `NaN` if
 * there is a value that is not a usable number (NaN, ±Infinity, a text that is not a figure, a boolean).
 */
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'string') {
    const s = value.trim()
    return NUMERIC.test(s) ? Number(s) : Number.NaN
  }
  return Number.NaN
}

/** The aggregate of a column over some rows, as in SQL: `count` counts present values; the others ignore nulls. */
export function aggregate(rows: Row[], column: string, how: Aggregate = 'sum'): number | null {
  if (how === 'count') return rows.reduce((n, row) => (row[column] === null || row[column] === undefined ? n : n + 1), 0)
  const values: number[] = []
  for (const row of rows) {
    const n = toNumber(row[column])
    if (n !== null) values.push(n)
  }
  if (values.length === 0) return null
  if (values.some((v) => !Number.isFinite(v))) return Number.NaN
  switch (how) {
    case 'sum':
      return values.reduce((a, b) => a + b, 0)
    case 'avg':
      return values.reduce((a, b) => a + b, 0) / values.length
    case 'max':
      return Math.max(...values)
    case 'min':
      return Math.min(...values)
  }
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const WITH_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/

export interface DateParts {
  y: number
  m: number
  d: number
  h: number
  min: number
  s: number
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>()
function zoneFormat(timeZone: string): Intl.DateTimeFormat {
  let f = zoneFormats.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    zoneFormats.set(timeZone, f)
  }
  return f
}

/**
 * The wall-clock date and time of a value: a date (`2026-10-07`) or a time without zone as they were stored; an instant
 * with a zone (`2026-10-07T03:00:00Z`, `…-06:00`) in the viewer's zone. `null` if it is not a date.
 */
export function dateParts(value: unknown, timeZone: string): DateParts | null {
  if (typeof value !== 'string') return null
  const d = DATE_ONLY.exec(value)
  if (d) return { y: Number(d[1]), m: Number(d[2]), d: Number(d[3]), h: 0, min: 0, s: 0 }
  const t = WITH_TIME.exec(value)
  if (!t) return null
  if (!t[7]) return { y: Number(t[1]), m: Number(t[2]), d: Number(t[3]), h: Number(t[4]), min: Number(t[5]), s: Number(t[6] ?? 0) }
  const instant = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(instant.getTime())) return null
  const parts = Object.fromEntries(zoneFormat(timeZone).formatToParts(instant).map((p) => [p.type, p.value]))
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day), h: Number(parts.hour), min: Number(parts.minute), s: Number(parts.second) }
}

/** Milliseconds of the wall-clock time (no zone) of a date value, to compare and draw on a timeline. */
export function wallMs(value: unknown, timeZone: string): number | null {
  const p = dateParts(value, timeZone)
  return p ? Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) : null
}

/** The instant of a date value, for comparing it (a date without a time, as its civil midnight). */
function instantOf(value: unknown): number | null {
  if (typeof value !== 'string') return null
  if (DATE_ONLY.test(value)) return Date.parse(`${value}T00:00:00Z`)
  const t = WITH_TIME.exec(value)
  if (!t) return null
  const ms = Date.parse(t[7] ? value.replace(' ', 'T') : `${value.replace(' ', 'T')}Z`)
  return Number.isNaN(ms) ? null : ms
}

/**
 * The maximum or minimum of a date or date-time column: the value as is (to draw it as a date), `null` with no
 * values, or `NaN` if any present value is not a date.
 */
export function extremeDate(rows: Row[], column: string, how: 'max' | 'min'): string | null | typeof Number.NaN {
  let best: { value: string; at: number } | null = null
  for (const row of rows) {
    const value = row[column]
    if (value === null || value === undefined) continue
    const at = instantOf(value)
    if (at === null) return Number.NaN
    if (!best || (how === 'max' ? at > best.at : at < best.at)) best = { value: value as string, at }
  }
  return best ? best.value : null
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The group key of a value: its text, or with `granularity` the start of its hour, day or month in the viewer's zone
 * (`2026-10-07 09:00:00`, `2026-10-07`, `2026-10-01`). `null` is the "no value" group.
 */
export function keyOf(value: unknown, granularity?: Granularity, timeZone = 'UTC'): string | null {
  if (value === null || value === undefined) return null
  if (granularity) {
    const p = dateParts(value, timeZone)
    if (!p) return String(value)
    if (granularity === 'month') return `${p.y}-${pad(p.m)}-01`
    if (granularity === 'day') return `${p.y}-${pad(p.m)}-${pad(p.d)}`
    return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.h)}:00:00`
  }
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** The rows by key, in the order in which each key first appears. */
export function groupBy(rows: Row[], key: (row: Row) => string | null): Map<string | null, Row[]> {
  const groups = new Map<string | null, Row[]>()
  for (const row of rows) {
    const k = key(row)
    const list = groups.get(k)
    if (list) list.push(row)
    else groups.set(k, [row])
  }
  return groups
}

/** Order of two aggregated values: nulls and non-numeric values last in both directions, like `NULLS LAST`. */
export function compareValues(a: number | null, b: number | null, dir: 1 | -1): number {
  const bad = (v: number | null) => v === null || Number.isNaN(v)
  if (bad(a) && bad(b)) return 0
  if (bad(a)) return 1
  if (bad(b)) return -1
  return dir * ((a as number) - (b as number))
}

/** `"-total"` → `{ column: "total", dir: -1 }`. */
export function parseOrder(order: string | undefined): { column: string; dir: 1 | -1 } | null {
  if (!order) return null
  return order.startsWith('-') ? { column: order.slice(1), dir: -1 } : { column: order, dir: 1 }
}

/** Does the row meet an indicator's filter? */
export function passes(row: Row, filter: { column: string; greater_than?: number; less_than?: number; equals?: number | string | boolean } | undefined): boolean {
  if (!filter) return true
  const value = row[filter.column]
  if (filter.equals !== undefined) {
    if (typeof filter.equals === 'number') {
      if (toNumber(value) !== filter.equals) return false
    } else if (typeof filter.equals === 'boolean') {
      if (value !== filter.equals) return false
    } else if (String(value ?? '') !== filter.equals) return false
  }
  if (filter.greater_than !== undefined || filter.less_than !== undefined) {
    const n = toNumber(value)
    if (n === null || !Number.isFinite(n)) return false
    if (filter.greater_than !== undefined && !(n > filter.greater_than)) return false
    if (filter.less_than !== undefined && !(n < filter.less_than)) return false
  }
  return true
}

/** Columns that a piece asks for and the query lacks: they are reported, never drawn as empty or as zero. */
export function missingColumns(wanted: Array<string | undefined>, available: string[]): string[] {
  const have = new Set(available)
  return [...new Set(wanted.filter((c): c is string => typeof c === 'string' && !have.has(c)))]
}
