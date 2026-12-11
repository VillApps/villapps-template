import type { ReactNode } from 'react'
import { useT } from '../i18n/I18n'
import { toNumber } from './data'
import type { Mark } from './highlight'
import type { Align, CellFormat, Formatter, ResultColumn, TableColumn } from './types'

// How the table and the grouped view of a report write their cells.

const NUMERIC = new Set<string>(['currency', 'number', 'percent', 'integer'])

export function alignOf(column: TableColumn & { aggregate?: string }, type: ResultColumn['type'] | undefined): Align {
  if (column.align) return column.align
  if (column.format) return NUMERIC.has(column.format) ? 'end' : 'start'
  return type === 'integer' || type === 'decimal' || column.aggregate === 'count' ? 'end' : 'start'
}

/**
 * A cell: the name that `values` gives to its value in `column`, if it gives one; otherwise, with number format, the figure (or "not a
 * number"); with `date`, only the day; without format, according to its type.
 */
export function cellText(value: unknown, format: CellFormat | undefined, type: ResultColumn['type'] | undefined, f: Formatter, column?: string): string {
  if (value === null || value === undefined) return ''
  const named = column === undefined ? undefined : f.name(column, value)
  if (named !== undefined) return named
  if (format === 'date') return f.date(typeof value === 'string' ? dayPart(value, f.timeZone) : String(value))
  if (format === 'datetime') return f.date(String(value))
  if (format) return f.number(toNumber(value), format)
  return f.cell(value, type)
}

/** The day of an instant in the viewer's zone; a date, as is. */
function dayPart(value: string, timeZone: string): string {
  const instant = /^\d{4}-\d{2}-\d{2}[T ].*(Z|[+-]\d{2}(:?\d{2})?)$/.test(value) ? new Date(value.replace(' ', 'T')) : null
  if (!instant || Number.isNaN(instant.getTime())) return value.slice(0, 10)
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant).map((p) => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** The highlighted value: with its note or, without one, said for whoever cannot see the color. */
export function Marked({ mark, children, format }: { mark: Mark | undefined; children: ReactNode; format: Formatter }) {
  const t = useT()
  if (!mark) return <>{children}</>
  const note = format.text(mark.rule.note)
  return (
    <strong className={`cell-mark tone-${mark.tone}`} data-highlight={mark.tone}>
      {children}
      {note ? ` · ${note}` : <span className="sr-only"> · {t('report.highlighted')}</span>}
    </strong>
  )
}
