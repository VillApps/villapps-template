import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { isPermissionDenied, permissionDenials, type EngineError, type QueryParams, type QueryResult } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useQuery } from '../engine/useQuery'
import { useT } from '../i18n/I18n'
import { licenseRuleKey } from '../license/license'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { useAtomLabels } from '../permissions/labels'
import { missingColumns } from './data'
import { bindParams, type Applied, type BoundParams, type DeclaredParam } from './filters'
import type { Formatter, PieceContext, PieceStatus, QuerySource } from './types'

// What the pieces of a report (indicator, chart, table and grouped view) share: reading their query with the report's
// filters, saying what cannot be drawn and leaving room for their actions. What the engine does not allow to be read is
// not drawn: the piece says it is reserved, without a value and without being left blank.

type AtomsOf = ReturnType<typeof useEngine>['atoms']

/** The parameters a query declares; `null` if the page does not know its atom or its definition. */
export function declaredParams(atoms: AtomsOf, query: string): DeclaredParam[] | null {
  const entry = atoms.find((a) => a.kind === 'query' && (a.id === query || (a.definition as { aliases?: string[] } | null)?.aliases?.includes(query)))
  if (!entry?.definition) return null
  return (entry.definition as { params?: DeclaredParam[] }).params ?? []
}

export interface PieceData extends BoundParams {
  data: QueryResult | null
  records: Array<Record<string, unknown>>
  error: EngineError | null
  /** It is being read with other filters and what is shown is the previous result. */
  stale: boolean
  refetch: () => void
}

/**
 * The query of a piece with the report's filters. When a filter changes, the previous result stays in view, flagged, until
 * the new one arrives: that way the chart keeps its zoom and its legend. On an error (e.g. a permission that was removed)
 * the previous result is dropped: a value that can no longer be read never stays in view.
 */
export function usePiece(source: QuerySource, applied: Applied, timeZone: string): PieceData {
  const { atoms } = useEngine()
  const bound = bindParams(source.params, declaredParams(atoms, source.query), applied, timeZone)
  const read = useQuery(source.query, bound.params)
  const kept = useRef<{ query: string; data: QueryResult; records: PieceData['records'] } | null>(null)
  if (read.error || kept.current?.query !== source.query) kept.current = null
  if (read.data && !read.error) kept.current = { query: source.query, data: read.data, records: read.records }
  const stale = !read.error && !read.data && kept.current !== null
  return { ...bound, data: read.data ?? kept.current?.data ?? null, records: read.data ? read.records : (kept.current?.records ?? []), error: read.error, stale, refetch: read.refetch }
}

/** The state of a piece, and what to say if it has no data to draw. */
export function pieceState(piece: PieceData, source: QuerySource, columns: Array<string | undefined>): { status: PieceStatus; missing: string[] } {
  if (piece.error) return { status: isPermissionDenied(piece.error) ? 'withheld' : 'error', missing: [] }
  if (!piece.data) return { status: 'loading', missing: [] }
  const missing = missingColumns(columns, piece.data.columns.map((c) => c.name))
  if (missing.length > 0) return { status: 'missing', missing }
  if (piece.data.truncated) return { status: 'truncated', missing }
  return { status: piece.records.length === 0 ? 'empty' : 'ready', missing }
}

/** The state of each piece, for the actions of the whole report. */
export const ReportStatusContext = createContext<(piece: string, status: PieceStatus | null) => void>(() => undefined)
export const pieceKey = (kind: PieceContext['kind'], index: number) => `${kind}.${index}`

/** Tells the report the state of this piece. */
export function useReportStatus(kind: PieceContext['kind'], index: number, status: PieceStatus): void {
  const tell = useContext(ReportStatusContext)
  const key = pieceKey(kind, index)
  useEffect(() => {
    tell(key, status)
  }, [tell, key, status])
  useEffect(() => () => tell(key, null), [tell, key])
}

export type PieceActions = (piece: PieceContext) => ReactNode

/** The frame of a piece: its title with the actions slot, its body and the applied filters that do not narrow it. */
export function PieceCard(props: {
  className: string
  source: QuerySource
  piece: PieceData
  status: PieceStatus
  missing: string[]
  context: Omit<PieceContext, 'query' | 'params' | 'status' | 'stale'>
  actions?: PieceActions
  format: Formatter
  data?: Record<string, string | undefined>
  /** What is drawn with data (and, if requested, also without rows). */
  children: ReactNode
  /** Draw the body also without rows (a table shows its header). */
  paintEmpty?: boolean
  after?: ReactNode
}) {
  const t = useT()
  const { piece, status, source, format } = props
  useReportStatus(props.context.kind, props.context.index, status)
  const actions = props.actions?.({ ...props.context, query: source.query, params: piece.params, status, stale: piece.stale })
  return (
    <article className={props.className} data-withheld={status === 'withheld' ? 'true' : undefined} data-status={status} aria-busy={piece.stale || undefined} aria-label={props.context.title} {...props.data}>
      <header className="piece-header">
        <h2>{props.context.title}</h2>
        {actions ? <div className="piece-actions">{actions}</div> : null}
      </header>
      <FilterGaps piece={piece} format={format} />
      {piece.error ? (
        <QueryProblem error={piece.error} onRetry={piece.refetch} />
      ) : status === 'loading' ? (
        <p className="muted">{t('list.loading')}</p>
      ) : status === 'missing' ? (
        <MissingColumns columns={props.missing} query={source.query} />
      ) : status === 'truncated' ? (
        <Truncated query={source.query} />
      ) : status === 'empty' && !props.paintEmpty ? (
        <p className="muted">{t('report.empty')}</p>
      ) : (
        props.children
      )}
      {props.after}
    </article>
  )
}

/** An applied filter that this piece does not use: it is reported, so nobody reads the piece as filtered. */
export function FilterGaps({ piece, format }: { piece: Pick<PieceData, 'ignored' | 'unfit'>; format: Formatter }) {
  const t = useT()
  if (piece.ignored.length === 0 && piece.unfit.length === 0) return null
  return (
    <>
      {piece.ignored.length ? <p className="muted chart-note" data-filters="ignored">{t('report.filters.ignored', { what: piece.ignored.map((f) => format.text(f.label)).join(', ') })}</p> : null}
      {piece.unfit.length ? <p className="banner banner-warn" role="alert">{t('report.filters.unfit', { what: piece.unfit.map((f) => format.text(f.label)).join(', ') })}</p> : null}
    </>
  )
}

export function MissingColumns({ columns, query }: { columns: string[]; query: string }) {
  const t = useT()
  return <p className="banner banner-warn" role="alert">{t('report.problem.missing_columns', { columns: columns.join(', '), query })}</p>
}

/** The query returned more rows than the engine allows to be read: the piece does not draw a figure over part of them. */
export function Truncated({ query }: { query: string }) {
  const t = useT()
  return <p className="banner banner-warn" role="alert" data-problem="truncated">{t('report.truncated', { query })}</p>
}

/** What the engine did not allow to be read. A denied permission leaves the piece reserved with the atom that names it; any other error, as is. */
export function QueryProblem({ error, onRetry }: { error: EngineError; onRetry: () => void }) {
  const t = useT()
  const labels = useAtomLabels()
  if (isPermissionDenied(error)) {
    const byLicense = permissionDenials(error).map((d) => licenseRuleKey(d.rule)).find((key) => key !== null)
    const atoms = permissionDenials(error).map((d) => d.atom).filter((a): a is NonNullable<typeof a> => Boolean(a))
    return (
      <div className="withheld-piece" role="note">
        <p className="withheld-text">{t(byLicense ?? 'report.withheld')}</p>
        {atoms.length ? (
          <p className="muted">
            {atoms.map((a, i) => (
              <span key={a}>
                {i > 0 ? ', ' : null}
                {labels.describe(a)} <code className="atom" data-atom={a}>{a}</code>
              </span>
            ))}
          </p>
        ) : null}
      </div>
    )
  }
  return (
    <EngineErrorNotice error={error}>
      <button type="button" onClick={onRetry}>{t('report.retry')}</button>
    </EngineErrorNotice>
  )
}

/** The parameters a piece is read with, for whoever exports the whole report. */
export function boundParams(source: QuerySource, atoms: AtomsOf, applied: Applied, timeZone: string): QueryParams | undefined {
  return bindParams(source.params, declaredParams(atoms, source.query), applied, timeZone).params
}
