import { useState } from 'react'
import { EngineErrorNotice, ExportMenu, useExport, useI18n, useQuery, useT, type ViewProps } from '@villapps/base'

/**
 * A minimal custom screen: it reads the `app.notes_by_status` query with `useQuery`. It knows nothing about the change
 * flow: when someone creates, edits or deletes a note, the engine announces that `notes` changed and only this query
 * is read again.
 */
export default function Overview({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const [minPriority, setMinPriority] = useState(0)
  // Export the query being viewed: only if this screen's export permission allows it (`exports` in screen.json).
  const exp = useExport()
  const choices = exp.canExportQuery('app.notes_by_status')
    ? exp.formats.map((format) => ({ key: format, label: t(`export.${format}`), run: () => exp.exportQuery('app.notes_by_status', { format, params: { min_priority: minPriority } }) }))
    : []
  const { records, loading, refreshing, error, refetch } = useQuery('app.notes_by_status', { min_priority: minPriority })
  const total = records.reduce((sum, row) => sum + Number(row.total ?? 0), 0)

  return (
    <div className="overview">
      <header className="screen-header">
        <div>
          <h1>{text(screen.title)}</h1>
          {screen.description ? <p className="muted">{text(screen.description)}</p> : null}
        </div>
        <ExportMenu label={t('export.title')} choices={choices} />
      </header>
      <div className="field">
        <label htmlFor="overview-min-priority">{t('example.min_priority')}</label>
        <input
          id="overview-min-priority"
          className="control"
          type="number"
          min={0}
          max={5}
          value={minPriority}
          onChange={(e) => setMinPriority(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
        />
      </div>
      {error ? (
        // A denied permission (for example, a field that the query reads) says which atom was denied; the rest of the app carries on.
        <EngineErrorNotice error={error}>
          <button type="button" onClick={refetch}>
            {t('example.retry')}
          </button>
        </EngineErrorNotice>
      ) : null}
      {loading ? (
        <p className="muted">{t('list.loading')}</p>
      ) : (
        <div className="table-wrap" aria-busy={refreshing}>
          <table>
            <thead>
              <tr>
                <th>{t('example.status')}</th>
                <th>{t('example.total')}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((row) => (
                <tr key={String(row.status)}>
                  <td>{String(row.status)}</td>
                  <td className="cell-number">{String(row.total)}</td>
                </tr>
              ))}
              {records.length === 0 ? (
                <tr>
                  <td colSpan={2} className="muted">
                    {t('example.empty')}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
      {!loading ? <p className="muted">{t('example.sum', { total })}</p> : null}
    </div>
  )
}
