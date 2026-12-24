import { useCallback, useMemo, useState } from 'react'
import { EngineError, type AtomEntry, type DetailDeclaration, type EngineRecord, type RecordPage, type ScreenDefinition } from '../../../sdk'
import { screenOf, useAtomIndex, useChangeVersion, useEngine } from '../engine/EngineContext'
import { useSteadyRead } from '../engine/useSteadyRead'
import { useI18n, useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { WithheldColumns } from '../permissions/Withheld'
import { usable } from '../shell/menu'
import { may } from './allowed'
import { dependsOnToday, useColumns, useJoinFields, useScreenWithExpiry } from './columns'
import { useToday } from './useToday'

/** How many rows a detail shows. */
export const DETAIL_LIMIT = 100

export interface VisibleDetail {
  detail: DetailDeclaration
  entry: AtomEntry
  screen: ScreenDefinition
}

/** The details the page's user can see: a child screen that is not granted to them is omitted. */
export function useDetails(screen: ScreenDefinition): VisibleDetail[] {
  const index = useAtomIndex()
  return useMemo(
    () =>
      (screen.details ?? []).flatMap((detail) => {
        const entry = index.screens.get(detail.screen)
        const child = screenOf(entry)
        return entry && child && usable(entry) ? [{ detail, entry, screen: child }] : []
      }),
    [screen.details, index],
  )
}

interface Props {
  /** The parent screen. */
  screenId: string
  /** The open record, or `null` if it is not saved yet. */
  recordId: number | null
  details: VisibleDetail[]
  /** Changes when a row was saved or deleted right here: it is read again without waiting for the engine's notice. */
  refreshKey: number
  onOpen: (child: VisibleDetail, id: number) => void
  onNew: (child: VisibleDetail) => void
}

/** The detail panels of a record: its rows in other screens. */
export function DetailPanels({ screenId, recordId, details, refreshKey, onOpen, onNew }: Props) {
  const t = useT()
  if (details.length === 0) return null
  if (recordId === null) {
    return (
      <p className="muted" role="note">
        {t('details.unsaved')}
      </p>
    )
  }
  return (
    <div className="details">
      {details.map((d) => (
        <DetailPanel key={`${d.detail.screen}:${d.detail.by}`} child={d} screenId={screenId} recordId={recordId} refreshKey={refreshKey} onOpen={onOpen} onNew={onNew} />
      ))}
    </div>
  )
}

function DetailPanel({ child, screenId, recordId, refreshKey, onOpen, onNew }: { child: VisibleDetail; screenId: string; recordId: number } & Pick<Props, 'refreshKey' | 'onOpen' | 'onNew'>) {
  const { client, appId, grants, info, status } = useEngine()
  const { text } = useI18n()
  const t = useT()
  const index = useAtomIndex()
  const today = useToday()
  const screen = useScreenWithExpiry(child.screen)
  const childId = child.entry.id
  const tables = [screen.table, ...(screen.fields ?? []).map((f) => (f.relation ? screenOf(index.screens.get(f.relation.screen))?.table : undefined))]
  const version = useChangeVersion(...tables)
  const grantsKey = [...grants.denied].sort().join('|')
  const day = dependsOnToday(screen) ? today : undefined
  const [page, setPage] = useState<RecordPage | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const { by } = child.detail
  const limit = Math.min(DETAIL_LIMIT, status?.list_max_limit ?? Infinity)

  const read = useCallback(
    (alive: () => boolean) =>
      client.listRecords(appId, childId, { detail: { screen: screenId, record: recordId, by }, limit, today: day }).then(
        (result) => {
          if (!alive()) return
          setPage(result)
          setError(null)
        },
        (e) => {
          if (alive()) setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
        },
      ),
    [client, appId, childId, screenId, recordId, by, day, limit],
  )
  // Change notices do not stack reads: one at a time and at most one every `min_refetch_ms`.
  const changes = useMemo(() => ({}), [version, grantsKey, refreshKey, child.entry.fingerprint])
  useSteadyRead(read, changes, info?.limits.min_refetch_ms ?? 250)

  const { labelOf, withheldLabelOf, wraps, renderCell } = useColumns(screen, useJoinFields(page?.join_columns), today)
  const title = text(child.detail.title ?? screen.title)
        // The column that links to the parent would say the same on every row: it is the open record.
  const all = page?.columns ?? []
  const others = all.filter((c) => c !== by)
  const columns = others.some((c) => c !== 'id') ? others : all
  const openColumn = columns.find((c) => c !== 'id') ?? columns[0]
  const withheld = page ? (screen.list?.columns ?? []).filter((c) => page.denied_fields.includes(c)).map(withheldLabelOf) : []

  return (
    <section className="detail" aria-label={title}>
      <header className="detail-header">
        <h3>{title}</h3>
        {may(child.entry, 'create') ? (
          <button type="button" aria-label={t('form.create', { title })} onClick={() => onNew(child)}>
            {t('screen.new')}
          </button>
        ) : null}
      </header>
      {error ? <EngineErrorNotice error={error} /> : null}
      <WithheldColumns titles={withheld} />
      {page && page.records.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} scope="col">
                    {labelOf(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {page.records.map((record: EngineRecord) => (
                <tr key={record.id}>
                  {columns.map((c) => (
                    <td key={c} data-column={c} className={wraps(c) ? 'wrap' : undefined}>
                      {c === openColumn ? (
                        <button type="button" className="row-open" onClick={() => onOpen(child, record.id)}>
                          {renderCell(record, c)}
                        </button>
                      ) : (
                        renderCell(record, c)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {page ? <p className="muted detail-count">{page.records.length === 0 ? t('list.empty') : t('details.count', { n: page.records.length, total: page.total })}</p> : error ? null : <p className="muted">{t('list.loading')}</p>}
    </section>
  )
}
