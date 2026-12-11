import type { ReactNode } from 'react'
import { useT } from '../i18n/I18n'
import { keyOf, type Row } from './data'
import { Undrawn } from './frame'
import type { Mark } from './highlight'
import { ChartShapeError } from './shapes'
import type { Formatter, Granularity, Selection } from './types'

// What the base `Chart.tsx` files share: computing the shape without taking the card down and stating the signals in words.

/** Computes the chart's shape; a declaration error (e.g. `order` by a column that is not a series) is reported. */
export function shapeOrProblem<T>(compute: () => T): { data: T } | { problem: ChartShapeError } {
  try {
    return { data: compute() }
  } catch (error) {
    if (error instanceof ChartShapeError) return { problem: error }
    throw error
  }
}

export function ShapeProblem({ problem }: { problem: ChartShapeError }) {
  const t = useT()
  return (
    <p className="banner banner-warn" role="alert">
      <Undrawn />
      {t(`report.problem.${problem.rule}`, { detail: problem.detail })}
    </p>
  )
}

/** Notes under the chart: signals, what was not drawn and why. */
export function Notes({ items }: { items: Array<ReactNode | null | false | undefined> }) {
  const shown = items.filter(Boolean)
  if (shown.length === 0) return null
  return (
    <ul className="chart-notes">
      {shown.map((item, i) => (
        <li key={i} className="muted">{item}</li>
      ))}
    </ul>
  )
}

/** The selection of a category: the rows whose `x` (grouped the same way as the chart) is that key; it is stated by name. */
export function byKey(column: string, key: string | null, format: Formatter, granularity?: Granularity): Selection {
  return { label: format.key(key, granularity, column), match: (row: Row) => keyOf(row[column], granularity, format.timeZone) === key }
}

/** What is highlighted, also in words: which category and, if the rule carries one, its note. */
export function HighlightNotes({ labels, marks, format }: { labels: string[]; marks: Array<Array<Mark | undefined>>; format: Formatter }) {
  const t = useT()
  const hits = new Map<string, string>()
  for (const layer of marks) {
    layer.forEach((mark, i) => {
      if (mark) hits.set(labels[i]!, format.text(mark.rule.note))
    })
  }
  return <Notes items={[...hits].slice(0, HIGHLIGHT_NOTES).map(([what, note]) => (note ? t('report.highlight.note', { what, note }) : t('report.highlight', { what })))} />
}

/** How many are listed below, at most; next to their mark they are all listed. */
const HIGHLIGHT_NOTES = 5
