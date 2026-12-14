import { useMemo } from 'react'
import { useT } from '../i18n/I18n'
import { parseOrder } from './data'
import { compareCells } from './grouped'
import { rowMarks } from './highlight'
import { shapeOrProblem, ShapeProblem } from './kit'
import { alignOf, cellText, Marked } from './cells'
import { PieceCard, pieceState, usePiece, type PieceActions, type PieceData } from './pieces'
import { checkedOption } from './shapes'
import type { Applied } from './filters'
import type { Formatter, TableColumn, TableDeclaration } from './types'

/** Rows when `limit` is not declared. */
export const TABLE_LIMIT = 20
export const TABLE_MAX = 5000

/** A dashboard table: the declared columns of its query, in their order and with their format. */
export function TableCard({ table, index, format, applied, actions }: { table: TableDeclaration; index: number; format: Formatter; applied: Applied; actions?: PieceActions }) {
  const piece = usePiece(table, applied, format.timeZone)
  const columns = table.columns.map((c): TableColumn => (typeof c === 'string' ? { column: c } : c))
  const { status, missing } = pieceState(piece, table, [...columns.map((c) => c.column), parseOrder(table.order)?.column, ...(table.highlight ?? []).map((h) => h.column)])
  return (
    <PieceCard
      className="chart-card report-table"
      source={table}
      piece={piece}
      status={status}
      missing={missing}
      context={{ kind: 'table', index, title: format.text(table.title), svg: null }}
      actions={actions}
      format={format}
      paintEmpty
    >
      <TableBody table={table} columns={columns} piece={piece} format={format} />
    </PieceCard>
  )
}

function TableBody({ table, columns, piece, format }: { table: TableDeclaration; columns: TableColumn[]; piece: PieceData; format: Formatter }) {
  const t = useT()
  const types = new Map(piece.data?.columns.map((c) => [c.name, c.type]))
  const order = parseOrder(table.order)
  // Sort and mark all the rows only when they or the declaration change, not on every repaint.
  const { records } = piece
  const shaped = useMemo(
    () =>
      shapeOrProblem(() => {
        const order = parseOrder(table.order)
        const limit = checkedOption('limit', table.limit, 1, TABLE_MAX) ?? TABLE_LIMIT
        const sorted = order ? [...records].sort((a, b) => order.dir * compareCells(a[order.column], b[order.column], format.compare)) : records
        return sorted.slice(0, limit).map((row) => ({ row, marks: rowMarks(table.highlight, row) }))
      }),
    [table, records, format],
  )
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const shown = shaped.data
  return (
    <>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={format.text(table.title)}>
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.column} scope="col" className={`align-${alignOf(c, types.get(c.column))}`} aria-sort={order?.column === c.column ? (order.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  {c.label !== undefined ? format.text(c.label) : format.column(c.column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr><td colSpan={columns.length} className="muted">{t('report.empty')}</td></tr>
            ) : null}
            {shown.map(({ row, marks }, i) => (
              <tr key={i} className={marks.row ? `row-mark tone-${marks.row.tone}` : undefined} data-highlight={marks.row?.tone}>
                {columns.map((c) => (
                  <td key={c.column} className={`align-${alignOf(c, types.get(c.column))}${c.wrap ? ' wrap' : ''}`}>
                    <Marked mark={marks.cells.get(c.column)} format={format}><bdi>{cellText(row[c.column], c.format, types.get(c.column), format, c.column)}</bdi></Marked>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {piece.records.length > shown.length ? <p className="muted chart-note">{t('report.table.more', { n: format.number(shown.length, 'integer'), total: format.number(piece.records.length, 'integer') })}</p> : null}
      {table.note ? <p className="muted chart-note">{format.text(table.note)}</p> : null}
    </>
  )
}
