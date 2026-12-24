import { dateParts, keyComparer, REPORT_MAX_ROWS } from './data'
import type { Formatter, Granularity, NumberFormat, ResultColumn } from './types'
import type { LocalizedText } from '../../../sdk'

// How numbers, dates and keys are written in the language and zone of the viewer: with `Intl`, assuming no country.
// `number` and `percent` go with at most one decimal, the percentage as a number followed by "%". The
// currency is the one the report declares (ISO 4217); without it, the amount goes with two decimals and no symbol. A
// badly written currency is not guessed: the card reports it.

export interface FormatterOptions {
  language: string
  /** IANA zone of the viewer: groups and writes instants (`datetime`). */
  timeZone: string
  /** Today's date (`YYYY-MM-DD`) in that zone. */
  today: string
  currency?: string
  labels?: Record<string, LocalizedText>
  /** The visible name of each value, per column (the report's `values`). */
  values?: Record<string, Record<string, LocalizedText>>
  text: (value: LocalizedText | undefined | null) => string
  /** The text of the no-value group and of an unusable number, in the person's language. */
  noValue: string
  nonNumeric: string
  /** "Yes" and "No" of a boolean, as its field type writes them. */
  yes: string
  no: string
  /** The highest `limit` of a piece in this app (`report_max_rows`); 5000 if absent. */
  maxRows?: number
}

/** A declaration setting that cannot be used (e.g. a currency that does not exist): it is reported on the card. */
export class FormatOptionError extends Error {
  constructor(readonly option: string, readonly value: string) {
    super(`${option}: ${value}`)
  }
}

const cache = new Map<string, Intl.NumberFormat>()
function numberFormat(language: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${language}|${JSON.stringify(options)}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(language, options)
    cache.set(key, f)
  }
  return f
}

/** `null` if the code is an ISO 4217 currency that `Intl` knows; otherwise, the error that names it. */
export function currencyProblem(currency: string | undefined): FormatOptionError | null {
  if (currency === undefined) return null
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return new FormatOptionError('currency', String(currency))
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency })
  } catch {
    return new FormatOptionError('currency', currency)
  }
  const known = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
  if (known && !known('currency').includes(currency)) return new FormatOptionError('currency', currency)
  return null
}

export function formatNumber(value: number | null | undefined, format: NumberFormat | undefined, options: Pick<FormatterOptions, 'language' | 'currency' | 'noValue' | 'nonNumeric'>): string {
  if (value === null || value === undefined) return options.noValue
  if (!Number.isFinite(value)) return options.nonNumeric
  const { language, currency } = options
  switch (format) {
    case 'currency': {
      const problem = currencyProblem(currency)
      if (problem) throw problem
      return currency
        ? numberFormat(language, { style: 'currency', currency }).format(value)
        : numberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
    }
    case 'percent':
      return `${numberFormat(language, { maximumFractionDigits: 1 }).format(value)}%`
    case 'integer':
      return numberFormat(language, { maximumFractionDigits: 0 }).format(value)
    default:
      return numberFormat(language, { maximumFractionDigits: 1 }).format(value)
  }
}

/** A wall-clock date (already in the viewer's zone, or civil) written in the person's language. */
function wall(p: { y: number; m: number; d: number; h: number; min: number }, language: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(p.y, p.m - 1, p.d, p.h, p.min)))
}

/** The label of a date group: "7 Oct 2026, 9:00", "7 Oct 2026" or "Oct 2026", in the person's language. */
export function formatKey(key: string | null, granularity: Granularity | undefined, language: string, noValue: string): string {
  if (key === null) return noValue
  if (!granularity) return key
  // The key is already the wall-clock time in the viewer's zone (`keyOf`): it is written without converting it again.
  const p = dateParts(key, 'UTC')
  if (!p) return key
  return wall(p, language,
    granularity === 'month' ? { year: 'numeric', month: 'short' }
      : granularity === 'day' ? { year: 'numeric', month: 'short', day: 'numeric' }
        : { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** A date or date-time from the query: the date as is, the instant in the viewer's zone. */
export function formatDate(value: string, language: string, timeZone: string): string {
  const p = dateParts(value, timeZone)
  if (!p) return value
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  return wall(p, language, dateOnly ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * A detail cell, as the field type of its column writes it in the rest of the interface: date and date-time in the
 * language (and zone), "Yes"/"No", numbers as they arrive (a decimal does not lose digits) and JSON as text.
 */
export function formatCell(value: unknown, type: ResultColumn['type'] | undefined, options: Pick<FormatterOptions, 'language' | 'timeZone' | 'yes' | 'no'>): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? options.yes : options.no
  if ((type === 'date' || type === 'datetime') && typeof value === 'string') return formatDate(value, options.language, options.timeZone)
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/**
 * The name that `values` gives to a column value, compared as text (`1`, `true`); `undefined` if it does not name it.
 * Only each map's own entries: a value like `constructor` is not taken from `Object`.
 */
export function valueName(values: FormatterOptions['values'], column: string, value: unknown, text: FormatterOptions['text']): string | undefined {
  if (value === null || value === undefined || typeof value === 'object') return undefined
  const names = values !== undefined && Object.hasOwn(values, column) ? values[column] : undefined
  if (!names) return undefined
  const key = String(value)
  return Object.hasOwn(names, key) ? text(names[key]) : undefined
}

export function makeFormatter(options: FormatterOptions): Formatter {
  const name = (column: string, value: unknown) => valueName(options.values, column, value, options.text)
  return {
    language: options.language,
    timeZone: options.timeZone,
    today: options.today,
    weekStart: weekStartOf(options.language),
    compare: keyComparer(options.language),
    maxRows: options.maxRows ?? REPORT_MAX_ROWS,
    number: (value, format) => formatNumber(value, format, options),
    key: (key, granularity, column) => (column !== undefined && !granularity ? name(column, key) : undefined) ?? formatKey(key, granularity, options.language, options.noValue),
    date: (value) => formatDate(value, options.language, options.timeZone),
    cell: (value, type, column) => (column !== undefined ? name(column, value) : undefined) ?? formatCell(value, type, options),
    name,
    column: (name) => (options.labels?.[name] !== undefined ? options.text(options.labels[name]) : name),
    text: options.text,
  }
}

/**
 * The first day of the calendar week according to the language: Sunday in Spanish, English and
 * Hindi; Monday in Chinese and Russian; Saturday in Arabic. 0 = Sunday.
 */
export function weekStartOf(language: string): number {
  const base = language.toLowerCase().split('-')[0]
  if (base === 'zh' || base === 'ru') return 1
  if (base === 'ar') return 6
  return 0
}

/** The day (`YYYY-MM-DD`) of an instant in a zone: the viewer's "today". */
export function dayIn(instant: Date, timeZone: string): string {
  const p = dateParts(instant.toISOString(), timeZone)!
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}
