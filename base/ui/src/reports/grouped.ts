import { aggregate, extremeDate, groupBy, keyOf, parseOrder, toNumber, type Row } from './data'
import { checkedOption, ChartShapeError, limitOf } from './shapes'
import type { GroupedDeclaration, ResultColumn } from './types'

// The grouped view, pure: the tree of groups with their subtotals, what is open and in what order.
// The subtotals cover all the rows of the query, the limit applies only to the
// detail rows, and opening or closing never re-reads.

export const GROUPED_LIMIT = 1000
export const GROUPED_LEVELS = 5

export type GroupValue = number | string | null

export interface GroupNode {
  /** The keys from the first level: they identify the node even if the data changes. */
  path: Array<string | null>
  level: number
  /** The column's value in its first row, to write it as its type. */
  raw: unknown
  count: number
  values: Record<string, GroupValue>
  children: GroupNode[]
  rows: Row[]
}

export interface GroupedOrder {
  column: string
  dir: 1 | -1
}

interface GroupContext {
  timeZone: string
  compare: (a: string | null, b: string | null) => number
  types: Map<string, ResultColumn['type']>
  /** The highest `limit` of the app (`report_max_rows`). */
  maxRows?: number
}

export function checkGrouped(def: GroupedDeclaration, maxRows?: number): void {
  if (!Array.isArray(def.group_by) || def.group_by.length < 1 || def.group_by.length > GROUPED_LEVELS || new Set(def.group_by).size !== def.group_by.length) {
    throw new ChartShapeError('invalid_option', `group_by: ${JSON.stringify(def.group_by)} (1–${GROUPED_LEVELS})`)
  }
  if (!Array.isArray(def.columns) || def.columns.length === 0) throw new ChartShapeError('invalid_option', `columns: ${JSON.stringify(def.columns)}`)
  checkedOption('open_levels', def.open_levels, 0, GROUPED_LEVELS)
  limitOf(def.limit, maxRows)
  const stray = Object.keys(def.granularity ?? {}).find((c) => !def.group_by.includes(c))
  if (stray !== undefined) throw new ChartShapeError('invalid_option', `granularity: ${stray}`)
  const band = def.columns.find((c) => c.band !== undefined && !(def.bands ?? []).some((b) => b.name === c.band))
  if (band) throw new ChartShapeError('invalid_option', `band: ${band.band}`)
  const order = parseOrder(def.order)
  if (order && !orderable(def).has(order.column)) throw new ChartShapeError('invalid_option', `order: ${def.order}`)
}

/** Which columns can be sorted by: those with an aggregate, those of the detail and the levels. */
export function orderable(def: GroupedDeclaration): Set<string> {
  return new Set([...def.group_by, ...def.columns.map((c) => c.column)])
}

function valuesOf(def: GroupedDeclaration, rows: Row[], types: GroupContext['types']): Record<string, GroupValue> {
  const out: Record<string, GroupValue> = {}
  for (const c of def.columns) {
    if (!c.aggregate) continue
    const type = types.get(c.column)
    out[c.column] = (type === 'date' || type === 'datetime') && (c.aggregate === 'max' || c.aggregate === 'min') ? extremeDate(rows, c.column, c.aggregate) : aggregate(rows, c.column, c.aggregate)
  }
  return out
}

/** Two cell values: numbers by value, everything else as text in the language's order; no value comes after everything. */
export function compareCells(a: unknown, b: unknown, compare: GroupContext['compare']): number {
  const empty = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
  if (empty(a) || empty(b)) return empty(a) && empty(b) ? 0 : empty(a) ? 1 : -1
  // A single order for everything (numbers by value, before texts): the result does not depend on how they came in.
  const key = (v: unknown) => (typeof v === 'string' && !Number.isNaN(toNumber(v)) ? v.trim() : keyOf(v))
  return compare(key(a), key(b))
}

/** The complete tree, sorted, and the grand total. */
export function groupTree(def: GroupedDeclaration, rows: Row[], ctx: GroupContext, order: GroupedOrder | null): { nodes: GroupNode[]; totals: Record<string, GroupValue>; count: number } {
  checkGrouped(def, ctx.maxRows)
  const aggregated = new Set(def.columns.filter((c) => c.aggregate).map((c) => c.column))
  const build = (list: Row[], level: number, parent: Array<string | null>): GroupNode[] => {
    const column = def.group_by[level - 1]!
    const groups = groupBy(list, (row) => keyOf(row[column], def.granularity?.[column], ctx.timeZone))
    const nodes = [...groups.entries()].map(([key, own]): GroupNode => {
      const path = [...parent, key]
      return { path, level, raw: own[0]![column], count: own.length, values: valuesOf(def, own, ctx.types), children: level < def.group_by.length ? build(own, level + 1, path) : [], rows: level < def.group_by.length ? [] : own }
    })
    const byKey = (a: GroupNode, b: GroupNode) => ctx.compare(a.path[level - 1]!, b.path[level - 1]!)
    if (order && aggregated.has(order.column)) nodes.sort((a, b) => order.dir * compareCells(a.values[order.column], b.values[order.column], ctx.compare) || byKey(a, b))
    else nodes.sort((a, b) => (order?.column === column ? order.dir : 1) * byKey(a, b))
    if (level === def.group_by.length && order && !def.group_by.includes(order.column)) {
      for (const node of nodes) node.rows = [...node.rows].sort((a, b) => order.dir * compareCells(a[order.column], b[order.column], ctx.compare))
    }
    return nodes
  }
  return { nodes: rows.length ? build(rows, 1, []) : [], totals: valuesOf(def, rows, ctx.types), count: rows.length }
}

/** The identity of a node, to remember whether it was opened or closed. */
export const nodeId = (path: Array<string | null>): string => JSON.stringify(path)

export type FlatRow = { kind: 'group'; node: GroupNode; id: string; open: boolean; expandable: boolean } | { kind: 'row'; row: Row; level: number; id: string }

/** What is visible: the groups (with their children if open) and, on the last level, their rows up to the limit. */
export function flatten(def: GroupedDeclaration, nodes: GroupNode[], isOpen: (node: GroupNode, id: string) => boolean, maxRows?: number): { rows: FlatRow[]; detail: number; hidden: number } {
  const limit = def.detail === false ? 0 : limitOf(def.limit, maxRows, GROUPED_LIMIT)
  const depth = def.group_by.length
  const out: FlatRow[] = []
  let detail = 0
  let hidden = 0
  const visit = (list: GroupNode[]) => {
    for (const node of list) {
      const id = nodeId(node.path)
      const expandable = node.level < depth || limit > 0
      const open = expandable && isOpen(node, id)
      out.push({ kind: 'group', node, id, open, expandable })
      if (!open) continue
      if (node.level < depth) visit(node.children)
      else {
        const shown = node.rows.slice(0, Math.max(0, limit - detail))
        shown.forEach((row, i) => out.push({ kind: 'row', row, level: depth, id: `${id}:${i}` }))
        detail += shown.length
        hidden += node.rows.length - shown.length
      }
    }
  }
  visit(nodes)
  return { rows: out, detail, hidden }
}
