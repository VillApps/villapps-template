import { keyOf, passes, toNumber, type Row } from './data'
import { ChartShapeError } from './shapes'
import type { HighlightRule, TableHighlight } from './types'

// What gets highlighted, pure: the conditions of a rule are those of an indicator's filter. Without rules nothing is
// highlighted, and neither is anything when a rule matches no category; a badly written one is
// reported on its card.

export interface Mark {
  tone: 'bad' | 'warn' | 'good'
  rule: HighlightRule
}

function checked(rule: HighlightRule, where: string): void {
  if (rule.equals === undefined && rule.greater_than === undefined && rule.less_than === undefined) throw new ChartShapeError('invalid_option', `highlight: ${where} (equals, greater_than, less_than)`)
  if (rule.tone !== undefined && !['bad', 'warn', 'good'].includes(rule.tone)) throw new ChartShapeError('invalid_option', `highlight.tone: ${String(rule.tone)}`)
}

/** The mark of each category of a series: by the key of `x`, or by the series value if the rule names its `y`. */
export function chartMarks(rules: HighlightRule[] | undefined, chart: { x: string; series: Array<{ y: string }> }, keys: Array<string | null>, values: Array<number | null>, y: string): Array<Mark | undefined> {
  if (!rules?.length) return []
  for (const rule of rules) {
    checked(rule, rule.column ?? chart.x)
    if (rule.column !== undefined && rule.column !== chart.x && !chart.series.some((s) => s.y === rule.column)) throw new ChartShapeError('invalid_option', `highlight.column: ${rule.column}`)
  }
  return keys.map((key, i) => {
    for (const rule of rules) {
      const byKey = rule.column === undefined || rule.column === chart.x
      if (!byKey && rule.column !== y) continue
      const hit = byKey
        ? matchesKey(key, rule)
        : passes({ v: values[i] }, { column: 'v', equals: rule.equals, greater_than: rule.greater_than, less_than: rule.less_than })
      if (hit) return { tone: rule.tone ?? 'bad', rule }
    }
    return undefined
  })
}

/** A group's key is text: `equals` compares its text (a number, also by its value). */
function matchesKey(key: string | null, rule: HighlightRule): boolean {
  if (key === null) return false
  if (rule.equals !== undefined && key !== String(rule.equals) && !(typeof rule.equals === 'number' && toNumber(key) === rule.equals)) return false
  return passes({ v: key }, { column: 'v', greater_than: rule.greater_than, less_than: rule.less_than })
}

/** What a table row highlights: the mark of each column and that of the whole row (`row: true`). */
export function rowMarks(rules: TableHighlight[] | undefined, row: Row): { cells: Map<string, Mark>; row: Mark | null } {
  const cells = new Map<string, Mark>()
  let whole: Mark | null = null
  for (const rule of rules ?? []) {
    checked(rule, rule.column)
    const value = row[rule.column]
    const comparable = typeof rule.equals === 'string' && value !== null && typeof value === 'object' ? { [rule.column]: keyOf(value) } : row
    if (value === undefined || !passes(comparable, rule)) continue
    const mark: Mark = { tone: rule.tone ?? 'bad', rule }
    if (rule.row) whole ??= mark
    if (!cells.has(rule.column)) cells.set(rule.column, mark)
  }
  return { cells, row: whole }
}
