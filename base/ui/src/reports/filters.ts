import type { QueryParams } from '../../../sdk'
import { dateParts } from './data'
import type { DatePreset, Formatter, PeriodFilter, ReportFilter } from './types'
import { DATE_PRESETS } from './types'

// The filter bar, pure: what the person chose (text per control), what value it gives each parameter and what each
// query receives. A query only receives the parameters it declares (the engine denies one it does not know); a piece that
// does not declare an applied filter says so, so nobody reads it as filtered. No React, clock or system time zone: today's
// date and the zone arrive as arguments.

/** What is typed in each control: by parameter name and, for a period chosen by name, `<key>::preset`. */
export type FilterValues = Record<string, string>

export interface FilterClock {
  today: string
  weekStart: number
  /** The language in which numbers are written; without it, with a dot. */
  language?: string
}

const separators = new Map<string, { decimal: string; digits: string[] }>()
function numberSigns(language: string) {
  let signs = separators.get(language)
  if (!signs) {
    const f = new Intl.NumberFormat(language, { useGrouping: false })
    signs = { decimal: f.formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.', digits: [...'0123456789'].map((d) => f.format(Number(d))) }
    separators.set(language, signs)
  }
  return signs
}

// The keyboard may produce the script's own digits even if the language writes them with 0-9, and vice versa.
const OWN_DIGITS = [0x0660, 0x06f0, 0x0966]

/** A number as written in the language (`1,5`, `١٫٥`), with a dot and digits 0-9; `null` if it cannot be told which it is. */
export function plainNumber(text: string, language?: string): string | null {
  const { decimal, digits } = language ? numberSigns(language) : { decimal: '.', digits: [] }
  const out = [...text.trim()].map((c) => {
    const own = digits.indexOf(c)
    if (own >= 0) return String(own)
    const code = c.codePointAt(0)!
    const zero = OWN_DIGITS.find((z) => code >= z && code <= z + 9)
    return zero === undefined ? c : String(code - zero)
  }).join('')
  const pattern = decimal === '.' ? /[\u066b]/g : new RegExp(`[\\u066b${decimal === ',' ? ',' : `\\u{${decimal.codePointAt(0)!.toString(16)}}`}]`, 'gu')
  // It is not guessed: with more than one separator, or with a single one that could be a thousands separator (`1,234`
  // is 1234 or 1.234 depending on the country where the same language is spoken).
  if ((out.match(/[.,\u066b]/g)?.length ?? 0) > 1) return null
  if (decimal === ',' && /^[-+]?[1-9]\d{0,2}[.,]\d{3}$/.test(out)) return null
  return out.replace(pattern, '.')
}

/** What is typed in a number control. What the report declares already comes with a dot: it is taken as is. */
function numberOf(f: Extract<ReportFilter, { param: string }>, values: FilterValues, language?: string): string | null {
  const text = (values[f.param] ?? '').trim()
  return f.default !== undefined && text === String(f.default) ? text : plainNumber(text, language)
}

/** The name a control is stored under: its parameter, or the first one of a period. */
export const keyOfFilter = (f: ReportFilter): string => (f.type === 'period' ? `${f.from ?? ''}~${f.to ?? ''}` : f.param)
export const paramsOfFilter = (f: ReportFilter): string[] => (f.type === 'period' ? [f.from, f.to].filter((p): p is string => Boolean(p)) : [f.param])

const DAY = 86_400_000
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const day = (y: number, m: number, d: number) => dayOf(Date.UTC(y, m, d))

/** The two dates (inclusive) of a ready-made period. */
export function presetRange(preset: DatePreset, { today, weekStart }: FilterClock): { from: string; to: string } {
  const now = dayMs(today)
  const date = new Date(now)
  const y = date.getUTCFullYear()
  const m = date.getUTCMonth()
  const week = now - ((date.getUTCDay() - weekStart + 7) % 7) * DAY
  const quarter = Math.floor(m / 3) * 3
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday':
      return { from: dayOf(now - DAY), to: dayOf(now - DAY) }
    case 'last_7_days':
      return { from: dayOf(now - 6 * DAY), to: today }
    case 'last_30_days':
      return { from: dayOf(now - 29 * DAY), to: today }
    case 'this_week':
      return { from: dayOf(week), to: dayOf(week + 6 * DAY) }
    case 'last_week':
      return { from: dayOf(week - 7 * DAY), to: dayOf(week - DAY) }
    case 'this_month':
      return { from: day(y, m, 1), to: day(y, m + 1, 0) }
    case 'last_month':
      return { from: day(y, m - 1, 1), to: day(y, m, 0) }
    case 'this_quarter':
      return { from: day(y, quarter, 1), to: day(y, quarter + 3, 0) }
    case 'last_quarter':
      return { from: day(y, quarter - 3, 1), to: day(y, quarter, 0) }
    case 'this_year':
      return { from: day(y, 0, 1), to: day(y, 11, 31) }
    case 'last_year':
      return { from: day(y - 1, 0, 1), to: day(y - 1, 11, 31) }
  }
}

export const presetsOf = (f: PeriodFilter): DatePreset[] => f.presets ?? [...DATE_PRESETS]

/** How the bar starts: what is declared in `default`. It is also where "Clear filters" returns to. */
export function defaultValues(filters: ReportFilter[]): FilterValues {
  const out: FilterValues = {}
  for (const f of filters) {
    if (f.default === undefined) continue
    if (f.type !== 'period') out[f.param] = String(f.default)
    else if (typeof f.default === 'string') out[`${keyOfFilter(f)}::preset`] = f.default
    else {
      if (f.default.from) out[`${keyOfFilter(f)}::from`] = f.default.from
      if (f.default.to) out[`${keyOfFilter(f)}::to`] = f.default.to
    }
  }
  return out
}

/** The two endpoints of a period as chosen (from the period by name, or the typed ones). */
export function periodEnds(f: PeriodFilter, values: FilterValues, clock: FilterClock): { from: string; to: string } {
  const preset = values[`${keyOfFilter(f)}::preset`]
  if (preset && (DATE_PRESETS as readonly string[]).includes(preset)) return presetRange(preset as DatePreset, clock)
  return { from: values[`${keyOfFilter(f)}::from`] ?? '', to: values[`${keyOfFilter(f)}::to`] ?? '' }
}

/** An already chosen value, with the endpoint it is if it comes from a period. */
export interface AppliedValue {
  text: string
  edge?: 'start' | 'end'
  filter: ReportFilter
}
export type Applied = Map<string, AppliedValue>

/** Why can't what is typed in a control be used? (`null`: it can.) */
export function problemOf(f: ReportFilter, values: FilterValues, clock: FilterClock): 'inverted' | 'not_a_number' | null {
  if (f.type === 'period') {
    const { from, to } = periodEnds(f, values, clock)
    // They are compared as far as both go: a day against a date-time of the same day is not reversed.
    const n = Math.min(from.length, to.length)
    return from && to && from.slice(0, n) > to.slice(0, n) ? 'inverted' : null
  }
  if (f.type === 'number') {
    const v = numberOf(f, values, clock.language)
    return v === null || !Number.isFinite(Number(v)) ? 'not_a_number' : null
  }
  return null
}

/** The value of each parameter according to the bar. An empty control, or one that cannot be used, sets nothing. */
export function appliedValues(filters: ReportFilter[], values: FilterValues, clock: FilterClock): Applied {
  const out: Applied = new Map()
  for (const f of filters) {
    if (problemOf(f, values, clock)) continue
    if (f.type === 'period') {
      const { from, to } = periodEnds(f, values, clock)
      if (f.from && from) out.set(f.from, { text: from, edge: 'start', filter: f })
      if (f.to && to) out.set(f.to, { text: to, edge: 'end', filter: f })
    } else {
      const text = f.type === 'number' ? (numberOf(f, values, clock.language) ?? '') : (values[f.param] ?? '').trim()
      if (text !== '') out.set(f.param, { text, filter: f })
    }
  }
  return out
}

export interface DeclaredParam {
  name: string
  type: 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime'
}

/** The instant of a wall-clock time in a zone. */
export function instantOfWall(wallMs: number, timeZone: string): number {
  let guess = wallMs
  // Two passes are enough: the first corrects the zone's offset; the second, a clock change in between.
  for (let i = 0; i < 2; i += 1) {
    const p = dateParts(new Date(guess).toISOString(), timeZone)!
    guess -= Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - wallMs
  }
  return guess
}

/**
 * What is sent to a parameter according to the type its query declares; `undefined` if what is typed does not fit it. A
 * period endpoint over `datetime` is the start of the day (or minute) or its last instant, in the viewer's zone.
 */
export function paramValue(v: AppliedValue, type: DeclaredParam['type'], timeZone: string): string | number | boolean | undefined {
  switch (type) {
    case 'integer':
    case 'decimal': {
      const n = Number(v.text)
      if (!Number.isFinite(n) || (type === 'integer' && !Number.isInteger(n))) return undefined
      // What a JavaScript number cannot hold exactly travels as text, which the engine also accepts.
      const digits = v.text.replace(/\D/g, '').length
      return digits > 15 && /^-?\d+(\.\d+)?$/.test(v.text) ? v.text : n
    }
    case 'boolean':
      return v.text === 'true' ? true : v.text === 'false' ? false : undefined
    case 'date':
      return /^\d{4}-\d{2}-\d{2}/.test(v.text) ? v.text.slice(0, 10) : undefined
    case 'datetime': {
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v.text)
      if (!m) return undefined
      const timed = m[4] !== undefined
      const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), timed ? Number(m[4]) : 0, timed ? Number(m[5]) : 0)
      if (v.edge !== 'end') return new Date(instantOfWall(wall, timeZone)).toISOString()
      // The end is inclusive: up to the last microsecond (the finest Postgres stores) of its day or minute.
      const next = instantOfWall(wall + (timed ? 60_000 : DAY), timeZone)
      return new Date(next - 1).toISOString().replace(/\.999Z$/, '.999999Z')
    }
    case 'text':
      return v.text
  }
}

export interface BoundParams {
  params: QueryParams | undefined
  /** Applied filters that this query does not declare: they do not narrow it and the piece says so. */
  ignored: ReportFilter[]
  /** Applied filters whose value does not fit the type the query declares. */
  unfit: ReportFilter[]
}

/** The parameters of a piece: its own and, on top, those of the bar that its query declares. */
export function bindParams(own: QueryParams | undefined, declared: DeclaredParam[] | null, applied: Applied, timeZone: string): BoundParams {
  if (applied.size === 0) return { params: own, ignored: [], unfit: [] }
  const params: QueryParams = { ...own }
  const ignored = new Set<ReportFilter>()
  const unfit = new Set<ReportFilter>()
  const taken = new Set<ReportFilter>()
  for (const [name, v] of applied) {
    const spec = declared?.find((p) => p.name === name)
    if (!spec) {
      ignored.add(v.filter)
      continue
    }
    const value = paramValue(v, spec.type, timeZone)
    if (value === undefined) unfit.add(v.filter)
    else {
      params[name] = value
      taken.add(v.filter)
    }
  }
  // A period of which the query declares only one endpoint does narrow it.
  return { params, ignored: [...ignored].filter((f) => !taken.has(f) && !unfit.has(f)), unfit: [...unfit] }
}

/** What is wrong in the bar's declaration, or `null`. `declared` are the parameters of the report's queries; `null` if any is not known. */
export function filtersProblem(filters: ReportFilter[], declared: Set<string> | null): string | null {
  const seen = new Set<string>()
  for (const f of filters) {
    const names = paramsOfFilter(f)
    if (!['period', 'text', 'number', 'date', 'boolean', 'choice'].includes(f.type)) return `filters.type: ${String((f as { type: unknown }).type)}`
    if (names.length === 0) return `filters.${f.type === 'period' ? 'from' : 'param'}: –`
    if (f.type === 'choice' && !f.choices && !f.options) return `filters.choices: ${f.param}`
    if (f.type === 'period') {
      const named = [...(f.presets ?? []), ...(typeof f.default === 'string' ? [f.default] : [])]
      const bad = named.find((p) => !(DATE_PRESETS as readonly string[]).includes(p))
      if (bad !== undefined) return `filters.presets: ${String(bad)}`
    }
    for (const name of names) {
      if (seen.has(name)) return `filters.param: ${name} ×2`
      seen.add(name)
    }
    if (declared && declared.size > 0 && !names.some((n) => declared.has(n))) return `filters.param: ${names.join(', ')}`
  }
  return null
}

/** The applied filters, in words, for print: their label and value. */
export function filtersInUse(filters: ReportFilter[], bar: { applied: FilterValues; chosen: Record<string, string> }, format: FilterClock & Pick<Formatter, 'text' | 'date'>, yes: string, no: string): Array<[string, string]> {
  const out: Array<[string, string]> = []
  for (const f of filters) {
    if (problemOf(f, bar.applied, format)) continue
    const label = format.text(f.label)
    if (f.type === 'period') {
      const { from, to } = periodEnds(f, bar.applied, format)
      // An end with a time is wall-clock time: it is written as is, without converting it to another zone.
      const say = (v: string) => (v.includes('T') ? v.replace('T', ' ') : v && format.date(v))
      if (from || to) out.push([label, `${say(from) || '…'} – ${say(to) || '…'}`])
      continue
    }
    const value = (bar.applied[f.param] ?? '').trim()
    if (value === '') continue
    const text = f.type === 'boolean' ? (value === 'true' ? yes : no) : f.type === 'choice' ? (bar.chosen[f.param] ?? value) : f.type === 'date' ? format.date(value) : value
    out.push([label, text])
  }
  return out
}
