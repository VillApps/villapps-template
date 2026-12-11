import { aggregate, extremeDate, missingColumns, passes, type Row } from './data'
import type { Indicator, ResultColumn } from './types'

// The figure of an indicator, pure: the aggregate of its column over the rows of its query that meet its filter.
// A sum with no values is 0; an average, maximum or minimum with no values reads
// "no value"; the maximum or minimum of a date is that date.

export type IndicatorValue =
  /** `value` is `null` if there were no values (reads "no value", never 0) and `NaN` if any was not a number. */
  | { kind: 'value'; value: number | null; rows: number }
  /** The maximum or minimum of a date column: the date as is (`null` with no values, `NaN` if any was not a date). */
  | { kind: 'date'; value: string | null | typeof Number.NaN; rows: number }
  /** The query lacks columns the indicator asks for: it says which. */
  | { kind: 'missing'; columns: string[] }
  /** The query arrived cut off at its row limit: no figure would be the true one. */
  | { kind: 'truncated' }

export function computeIndicator(indicator: Indicator, rows: Row[], columns: ResultColumn[], truncated = false): IndicatorValue {
  const missing = missingColumns([indicator.column, indicator.filter?.column], columns.map((c) => c.name))
  if (missing.length > 0) return { kind: 'missing', columns: missing }
  if (truncated) return { kind: 'truncated' }
  const kept = rows.filter((row) => passes(row, indicator.filter))
  const type = columns.find((c) => c.name === indicator.column)?.type
  if ((type === 'date' || type === 'datetime') && (indicator.aggregate === 'max' || indicator.aggregate === 'min')) {
    return { kind: 'date', value: extremeDate(kept, indicator.column, indicator.aggregate), rows: kept.length }
  }
  const value = aggregate(kept, indicator.column, indicator.aggregate)
  return { kind: 'value', value: value === null && indicator.aggregate === 'sum' ? 0 : value, rows: kept.length }
}
