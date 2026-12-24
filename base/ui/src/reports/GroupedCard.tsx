import { useMemo, useState } from 'react'
import { useT } from '../i18n/I18n'
import { alignOf, cellText, Marked } from './cells'
import { parseOrder } from './data'
import { flatten, groupTree, type GroupedOrder, type GroupNode } from './grouped'
import { rowMarks } from './highlight'
import { shapeOrProblem, ShapeProblem } from './kit'
import { PieceCard, pieceState, usePiece, type PieceActions, type PieceData } from './pieces'
import type { Applied } from './filters'
import type { Formatter, GroupedColumn, GroupedDeclaration } from './types'

/** Rows painted at once; the rest come with a button: thousands of open groups do not freeze the page. */
export const ROWS_AT_ONCE = 500

/**
 * A grouped view: levels that open and close with a button, subtotals in each, the grand total at the foot and
 * headers that sort (ascending, descending, the declared order). Opening, closing and sorting do not read again, and what is open
 * is kept when filtering.
 */
export function GroupedCard({ grouped, index, format, applied, actions }: { grouped: GroupedDeclaration; index: number; format: Formatter; applied: Applied; actions?: PieceActions }) {
  const piece = usePiece(grouped, applied, format.timeZone)
  const columns = Array.isArray(grouped.columns) ? grouped.columns : []
  const { status, missing } = pieceState(piece, grouped, [...(Array.isArray(grouped.group_by) ? grouped.group_by : []), ...columns.map((c) => c.column), ...(grouped.highlight ?? []).map((h) => h.column)])
  return (
    <PieceCard
      className="chart-card report-grouped"
      source={grouped}
      piece={piece}
      status={status}
      missing={missing}
      context={{ kind: 'grouped', index, title: format.text(grouped.title), svg: null }}
      actions={actions}
      format={format}
      paintEmpty
    >
      <GroupedBody grouped={grouped} piece={piece} format={format} />
    </PieceCard>
  )
}

function GroupedBody({ grouped, piece, format }: { grouped: GroupedDeclaration; piece: PieceData; format: Formatter }) {
  const t = useT()
  const [order, setOrder] = useState<GroupedOrder | null>(null)
  // What is open: down to which level, and the nodes the person opened or closed on top of that.
  const [base, setBase] = useState(grouped.open_levels ?? 1)
  const [toggled, setToggled] = useState<ReadonlySet<string>>(() => new Set())
  const [painted, setPainted] = useState(ROWS_AT_ONCE)
  const types = useMemo(() => new Map(piece.data?.columns.map((c) => [c.name, c.type])), [piece.data])
  const effective = order ?? parseOrder(grouped.order)
  const shaped = useMemo(
    () =>
      shapeOrProblem(() => {
        const tree = groupTree(grouped, piece.records, { timeZone: format.timeZone, compare: format.compare, types, maxRows: format.maxRows }, effective)
        // A badly written rule is also reported when there are no rows in view.
        rowMarks(grouped.highlight, {})
        return tree
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grouped, piece.records, format, types, effective?.column, effective?.dir],
  )
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const tree = shaped.data
  const visible = grouped.columns.filter((c) => c.visible !== false)
  const isOpen = (node: GroupNode, id: string) => toggled.has(id) !== node.level <= base
  const flat = flatten(grouped, tree.nodes, isOpen, format.maxRows)
  const rows = flat.rows.slice(0, painted)
  const toggle = (id: string) =>
    setToggled((old) => {
      const next = new Set(old)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const openTo = (level: number) => {
    setBase(level)
    setToggled(new Set())
  }
  const sort = (column: string) => setOrder((o) => (o?.column !== column ? { column, dir: 1 } : o.dir === 1 ? { column, dir: -1 } : null))
  const sortable = (column: string) => ({
    'aria-sort': effective?.column === column ? (effective.dir === 1 ? ('ascending' as const) : ('descending' as const)) : undefined,
  })
  const arrow = (column: string) => (effective?.column === column ? <span aria-hidden="true">{effective.dir === 1 ? ' ▲' : ' ▼'}</span> : null)
  const labelOf = (c: GroupedColumn) => (c.label !== undefined ? format.text(c.label) : format.column(c.column))
  const align = (c: GroupedColumn) => `align-${alignOf(c, types.get(c.column))}`
  const sumText = (c: GroupedColumn, value: unknown) => (value === null || value === undefined ? '' : cellText(value, c.format ?? (typeof value === 'number' ? (types.get(c.column) === 'integer' && c.aggregate !== 'avg' ? 'integer' : 'number') : undefined), types.get(c.column), format))
  const keyLabel = (node: GroupNode) => {
    const column = grouped.group_by[node.level - 1]!
    const key = node.path[node.level - 1]!
    if (key === null || key === '') return t('report.no_value')
    const unit = grouped.granularity?.[column]
    return unit ? format.key(key, unit) : format.cell(node.raw, types.get(column), column)
  }
  const bands = bandRuns(grouped, visible)
  const rowCount = (n: number) => t('report.grouped.rows', { n: format.number(n, 'integer') })
  return (
    <>
      <div className="chart-zoom" role="group" aria-label={t('report.grouped.levels')}>
        <button type="button" onClick={() => openTo(grouped.group_by.length)}>{t('report.grouped.expand')}</button>
        <button type="button" onClick={() => openTo(0)}>{t('report.grouped.collapse')}</button>
      </div>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={format.text(grouped.title)}>
        <table>
          <thead>
            {bands.length ? (
              <tr>
                <td />
                {bands.map((b, i) => (
                  <th key={i} scope="colgroup" colSpan={b.span} className={b.band ? `band band-${b.band.color}` : undefined}>{b.band ? format.text(b.band.label ?? b.band.name) : null}</th>
                ))}
              </tr>
            ) : null}
            <tr>
              <th scope="col" {...sortable(grouped.group_by.find((c) => c === effective?.column) ?? grouped.group_by[0]!)}>
                {grouped.group_by.map((column, i) => (
                  <span key={column}>
                    {i > 0 ? ' › ' : null}
                    <button type="button" className="sort" onClick={() => sort(column)}>{format.column(column)}{arrow(column)}</button>
                  </span>
                ))}
              </th>
              {visible.map((c) => (
                <th key={c.column} scope="col" className={align(c)} {...sortable(c.column)}>
                  <button type="button" className="sort" onClick={() => sort(c.column)}>{labelOf(c)}{arrow(c.column)}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tree.count === 0 ? <tr><td colSpan={visible.length + 1} className="muted">{t('report.empty')}</td></tr> : null}
            {rows.map((r) => {
              if (r.kind === 'group') {
                const marks = rowMarks(grouped.highlight, r.node.values)
                const label = keyLabel(r.node)
                return (
                  <tr key={r.id} className={`group-row${marks.row ? ` row-mark tone-${marks.row.tone}` : ''}`} data-level={r.node.level}>
                    <th scope="row" style={{ paddingInlineStart: `${0.75 + (r.node.level - 1) * 1.1}rem` }}>
                      {r.expandable ? (
                        <button type="button" className="group-toggle" aria-expanded={r.open} onClick={() => toggle(r.id)}>
                          <span className="group-arrow" aria-hidden="true" />
                          <bdi>{label}</bdi>
                        </button>
                      ) : (
                        <bdi>{label}</bdi>
                      )}{' '}
                      <span className="muted group-count"><span aria-hidden="true">({format.number(r.node.count, 'integer')})</span><span className="sr-only">{rowCount(r.node.count)}</span></span>
                    </th>
                    {visible.map((c) => (
                      <td key={c.column} className={align(c)}><Marked mark={marks.cells.get(c.column)} format={format}>{c.aggregate ? sumText(c, r.node.values[c.column]) : ''}</Marked></td>
                    ))}
                  </tr>
                )
              }
              const marks = rowMarks(grouped.highlight, r.row)
              return (
                <tr key={r.id} className={marks.row ? `row-mark tone-${marks.row.tone}` : undefined}>
                  <td />
                  {visible.map((c) => (
                    <td key={c.column} className={`${align(c)}${c.wrap ? ' wrap' : ''}`}>
                      <Marked mark={marks.cells.get(c.column)} format={format}><bdi>{cellText(r.row[c.column], c.format, types.get(c.column), format, c.column)}</bdi></Marked>
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('report.grouped.total')} <span className="muted group-count">{rowCount(tree.count)}</span></th>
              {visible.map((c) => <td key={c.column} className={align(c)}>{c.aggregate ? sumText(c, tree.totals[c.column]) : ''}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      {flat.rows.length > rows.length ? (
        <button type="button" onClick={() => setPainted((n) => n + ROWS_AT_ONCE)}>{t('report.grouped.more', { n: format.number(flat.rows.length - rows.length, 'integer') })}</button>
      ) : null}
      {flat.hidden > 0 ? <p className="muted chart-note">{t('report.grouped.truncated', { n: format.number(flat.detail, 'integer'), total: format.number(flat.detail + flat.hidden, 'integer') })}</p> : null}
    </>
  )
}

/** The column bands over the header: contiguous runs of the same band. */
function bandRuns(grouped: GroupedDeclaration, visible: GroupedColumn[]) {
  if (!grouped.bands?.length) return []
  const out: Array<{ band: NonNullable<GroupedDeclaration['bands']>[number] | null; span: number }> = []
  for (const c of visible) {
    const band = grouped.bands.find((b) => b.name === c.band) ?? null
    const last = out.at(-1)
    if (last && last.band === band) last.span += 1
    else out.push({ band, span: 1 })
  }
  return out
}
