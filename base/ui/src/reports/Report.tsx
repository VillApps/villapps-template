import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { LocalizedText } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { directionOf } from '../i18n/localize'
import { PieceExportMenu, ReportExportMenu } from '../exports/actions'
import { useExport } from '../exports/useExport'
import { useScreenId } from '../exports/ScreenContext'
import { ChartHost } from './ChartHost'
import { appliedValues, filtersInUse, type Applied } from './filters'
import { currencyProblem, dayIn, makeFormatter } from './format'
import { ChartFrameContext, type ChartFrame } from './frame'
import { GroupedCard } from './GroupedCard'
import { defaultLayout, layoutProblem } from './layout'
import { computeIndicator } from './indicators'
import { boundParams, declaredParams, FilterGaps, MissingColumns, PieceCard, pieceKey, pieceState, QueryProblem, ReportStatusContext, Truncated, usePiece, useReportStatus, type PieceActions } from './pieces'
import { columnsOfChart } from './registry'
import { ReportFilters, useReportFilters } from './ReportFilters'
import { TableCard } from './TableCard'
import type { ChartDeclaration, Formatter, Indicator, PieceContext, PieceStatus, ReportActionContext, ReportDefinition, ResultColumn, Selection } from './types'

// A report: the filter bar, the indicators, the charts in their grid and, below, the tables and the grouped views.
// Each piece reads its own query with `useQuery` (two pieces with the same query and the same parameters share the
// read) and keeps itself up to date. What the engine does not let be read is not painted: a query denied by a field the
// person reserved leaves its piece as "reserved", with its name, never at zero or empty; the other pieces keep going.
// A query that arrived cut off at its row limit is not painted either: a figure over part of the rows would look
// complete.

/** A piece the base draws marks itself `data-base-piece`, even inside a custom view's `data-own-view`: the check of the
 * AI's window then takes the compact controls it declares (`--villapps-compact`) as the base's. What a custom view hands
 * it to draw is wrapped back in `data-own-view`, where that declaration does not count. */
function ownCode(node: ReactNode): ReactNode {
  if (node === null || node === undefined || node === false || node === '') return node
  return <span data-own-view style={{ display: 'contents' }}>{node}</span>
}

/** At most the detail rows. */
export const DETAIL_ROWS = 500

/** The viewer's time zone (the system's, like the date and time editor) and their today: read here, not in the pure code. */
function viewerZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function useFormatter(report: ReportDefinition): Formatter {
  const { language, text } = useI18n()
  const t = useT()
  const maxRows = useEngine().status?.report_max_rows
  return useMemo(() => {
    const timeZone = viewerZone()
    return makeFormatter({
      language, timeZone, today: dayIn(new Date(), timeZone), currency: report.currency, labels: report.labels, values: report.values, text,
      noValue: t('report.no_value'), nonNumeric: t('report.non_numeric'), yes: t('field.boolean.yes'), no: t('field.boolean.no'), maxRows,
    })
  }, [language, report.currency, report.labels, report.values, text, t, maxRows])
}

export interface ReportProps {
  report: ReportDefinition
  title?: LocalizedText
  description?: LocalizedText
  /** Slot for the report's actions, next to its title. Without it, inside a screen, export and print. */
  actions?: (context: ReportActionContext) => ReactNode
  /** Slot for the actions of each chart, table and grouped view, next to its title. Without it, inside a screen, export. */
  pieceActions?: PieceActions
}

/** A declaration (`defineReport`) painted. A custom view can also use it inside its own content. */
export function Report({ report, title, description, actions: ownActions, pieceActions: ownPieceActions }: ReportProps) {
  // Inside a screen, a report brings the export and print buttons that its permission allows; a custom view
  // replaces them (or removes them) with its own actions.
  const screenId = useScreenId()
  const exp = useExport(screenId)
  const [printedAt, setPrintedAt] = useState(() => new Date())
  useEffect(() => {
    const stamp = () => setPrintedAt(new Date())
    window.addEventListener('beforeprint', stamp)
    return () => window.removeEventListener('beforeprint', stamp)
  }, [])
  const exportable = screenId !== null && (exp.allowed || exp.error !== null)
  // What a custom view puts in the slots is its own code inside this base piece: it goes back inside `data-own-view`.
  const actions = ownActions ? (c: ReportActionContext) => ownCode(ownActions(c)) : (exportable ? (c: ReportActionContext) => <ReportExportMenu exp={exp} context={c} onPrint={() => flushSync(() => setPrintedAt(new Date()))} /> : undefined)
  const pieceActions = ownPieceActions ? (c: PieceContext) => ownCode(ownPieceActions(c)) : (exportable ? (c: PieceContext) => <PieceExportMenu exp={exp} piece={c} /> : undefined)
  const { text, language } = useI18n()
  const { atoms } = useEngine()
  const format = useFormatter(report)
  const t = useT()
  const charts = report.charts ?? []
  const rows = report.layout ?? defaultLayout(charts.length)
  const pieces = piecesOf(report)
  const params = pieces.map((p) => declaredParams(atoms, p.source.query))
  const declared = params.includes(null) ? null : new Set(params.flatMap((list) => list!.map((p) => p.name)))
  const [statuses, setStatuses] = useState<Record<string, PieceStatus>>({})
  const tellStatus = useCallback((piece: string, status: PieceStatus | null) => {
    setStatuses((old) => {
      if ((old[piece] ?? null) === status) return old
      const { [piece]: _old, ...rest } = old
      return status === null ? rest : { ...rest, [piece]: status }
    })
  }, [])
  const bar = useReportFilters(report.filters, declared)
  const applied = useMemo(() => appliedValues(report.filters ?? [], bar.applied, format), [report.filters, bar.applied, format])
  // A report setting that cannot be used is reported in the report, naming the option: nothing is painted half-way with it.
  const currency = currencyProblem(report.currency)
  const layout = report.layout === undefined ? null : layoutProblem(report.layout, charts.length)
  const problem = currency ? { rule: 'invalid_option', detail: currency.message } : bar.problem ? { rule: 'invalid_option', detail: bar.problem } : layout
  const blocked = currency !== null || bar.problem !== null
  const reportTitle = text(title)
  const reportActions = problem ? null : actions?.({
    report,
    title: reportTitle,
    pieces: pieces.map(({ kind, index, title: name, source }) => ({ kind, index, title: text(name), query: source.query, params: boundParams(source, atoms, applied, format.timeZone), status: statuses[pieceKey(kind, index)] ?? 'loading' })),
  })
  return (
    <ReportStatusContext.Provider value={tellStatus}>
    <div className="report" data-base-piece dir={directionOf(language)} lang={language}>
      {title !== undefined || reportActions ? (
        <header className="screen-header">
          <div>
            {title !== undefined ? <h1>{reportTitle}</h1> : null}
            {description ? <p className="muted">{text(description)}</p> : null}
          </div>
          {reportActions ? <div className="report-actions">{reportActions}</div> : null}
        </header>
      ) : null}
      {/* Paper only: what date it is for and with which filters. */}
      <div className="report-print" aria-hidden="true">
        <p>{printedAt.toLocaleString(language, { dateStyle: 'long', timeStyle: 'short' })}</p>
        {filtersInUse(report.filters ?? [], bar, format, t('field.boolean.yes'), t('field.boolean.no')).map(([label, value]) => (
          <p key={label}>{label}: {value}</p>
        ))}
      </div>
      {problem ? (
        <p className="banner banner-warn" role="alert" data-problem={problem.rule}>{t(`report.problem.${problem.rule}`, { detail: problem.detail })}</p>
      ) : null}
      {!blocked && report.filters?.length ? <ReportFilters filters={report.filters} bar={bar} format={format} /> : null}
      {!blocked && report.indicators?.length ? (
        <section className="report-indicators">
          {report.indicators.map((indicator, i) => (
            <IndicatorCard key={i} index={i} indicator={indicator} format={format} applied={applied} />
          ))}
        </section>
      ) : null}
      {problem ? null : rows.map((row, r) => (
        <section key={r} className="report-row" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
          {row.map((i) => <ChartCard key={i} chart={charts[i]!} index={i} format={format} applied={applied} actions={pieceActions} />)}
        </section>
      ))}
      {blocked ? null : (report.tables ?? []).map((table, i) => <TableCard key={`t${i}`} table={table} index={i} format={format} applied={applied} actions={pieceActions} />)}
      {blocked ? null : (report.grouped ?? []).map((grouped, i) => <GroupedCard key={`g${i}`} grouped={grouped} index={i} format={format} applied={applied} actions={pieceActions} />)}
    </div>
    </ReportStatusContext.Provider>
  )
}

/** All the pieces that read a query, in the order they are seen. */
function piecesOf(report: ReportDefinition) {
  return [
    ...(report.indicators ?? []).map((p, index) => ({ kind: 'indicator' as const, index, title: p.label, source: p })),
    ...(report.charts ?? []).map((p, index) => ({ kind: 'chart' as const, index, title: p.title, source: p })),
    ...(report.tables ?? []).map((p, index) => ({ kind: 'table' as const, index, title: p.title, source: p })),
    ...(report.grouped ?? []).map((p, index) => ({ kind: 'grouped' as const, index, title: p.title, source: p })),
  ]
}

function IndicatorCard({ indicator, index, format, applied }: { indicator: Indicator; index: number; format: Formatter; applied: Applied }) {
  const t = useT()
  const piece = usePiece(indicator, applied, format.timeZone)
  const { status, missing } = pieceState(piece, indicator, [indicator.column, indicator.filter?.column])
  useReportStatus('indicator', index, status)
  const label = format.text(indicator.label)
  let body: ReactNode
  if (piece.error) body = <QueryProblem error={piece.error} onRetry={piece.refetch} />
  else if (!piece.data) body = <p className="muted">{t('list.loading')}</p>
  else {
    const result = computeIndicator(indicator, piece.records, piece.data.columns, piece.data.truncated)
    body =
      result.kind === 'missing' ? (
        <MissingColumns columns={missing} query={indicator.query} />
      ) : result.kind === 'truncated' ? (
        <Truncated query={indicator.query} />
      ) : result.kind === 'date' ? (
        <p className="indicator-value" data-value={String(result.value)}>
          {typeof result.value === 'string' ? format.date(result.value) : result.value === null ? t('report.no_value') : t('report.non_numeric')}
        </p>
      ) : (
        <p className="indicator-value" data-value={String(result.value)}>{format.number(result.value, indicator.format)}</p>
      )
  }
  return (
    <article className={`indicator tone-${indicator.tone ?? 'normal'}`} data-withheld={status === 'withheld' ? 'true' : undefined} data-status={status} aria-busy={piece.stale || undefined} aria-label={label}>
      <div className="indicator-label">{label}</div>
      {body}
      {indicator.note && !piece.error ? <p className="muted indicator-note">{format.text(indicator.note)}</p> : null}
      <FilterGaps piece={piece} format={format} />
    </article>
  )
}

function ChartCard({ chart, index, format, applied, actions }: { chart: ChartDeclaration; index: number; format: Formatter; applied: Applied; actions?: PieceActions }) {
  const piece = usePiece(chart, applied, format.timeZone)
  const { status: read, missing } = pieceState(piece, chart, columnsOfChart(chart))
  const [selection, setSelection] = useState<Selection | null>(null)
  const [svg, setSvg] = useState<SVGSVGElement | null>(null)
  const [undrawn, setUndrawn] = useState(false)
  const status: PieceStatus = read === 'ready' && undrawn ? 'failed' : read
  const title = format.text(chart.title)
  const detail = chart.detail !== false && chart.type !== 'gauge' && chart.type !== 'radar'
  // With the query in error (e.g. a field that was just reserved) the open detail is closed: it does not stay
  // showing values from the previous read.
  const failed = piece.error !== null
  useEffect(() => {
    if (failed) setSelection(null)
  }, [failed])
  const frame = useMemo<ChartFrame>(() => ({ interactive: detail, setSvg, setUndrawn }), [detail])
  const context: Omit<PieceContext, 'query' | 'params' | 'status' | 'stale'> = { kind: 'chart', index, title, svg: status === 'ready' ? svg : null }
  const open = selection && status === 'ready' && piece.data
  return (
    <PieceCard
      className="chart-card"
      source={chart}
      piece={piece}
      status={status}
      missing={missing}
      context={context}
      actions={actions}
      format={format}
      data={{ 'data-chart': chart.type }}
      after={open ? <DetailRows selection={selection} rows={piece.records} columns={piece.data!.columns} format={format} onClose={() => setSelection(null)} /> : null}
    >
      <ChartFrameContext.Provider value={frame}>
        <ChartHost chart={chart} rows={piece.records} columns={piece.data?.columns ?? []} format={format} onSelect={detail ? setSelection : undefined} svgRef={setSvg} />
      </ChartFrameContext.Provider>
    </PieceCard>
  )
}

function DetailRows({ selection, rows, columns, format, onClose }: { selection: Selection; rows: Array<Record<string, unknown>>; columns: ResultColumn[]; format: Formatter; onClose: () => void }) {
  const t = useT()
  const matched = rows.filter(selection.match)
  return (
    <div className="chart-detail" role="region" aria-label={t('report.detail', { what: selection.label })}>
      <div className="chart-detail-head">
        <strong>{t('report.detail', { what: selection.label })}</strong> <span className="muted">{t('report.detail.count', { n: matched.length })}</span>
        <button type="button" onClick={onClose}>{t('form.close')}</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>{columns.map((c) => <th key={c.name}>{format.column(c.name)}</th>)}</tr>
          </thead>
          <tbody>
            {matched.slice(0, DETAIL_ROWS).map((row, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.name}>{format.cell(row[c.name], c.type, c.name)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {matched.length > DETAIL_ROWS ? <p className="muted">{t('report.detail.more', { n: DETAIL_ROWS })}</p> : null}
    </div>
  )
}
