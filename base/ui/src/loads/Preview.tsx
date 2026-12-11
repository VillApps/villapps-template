import type { LoadPreview, LoadReject, LoadSuggestion, LoadWarning } from '../../../sdk'
import { useI18n, useT } from '../i18n/I18n'
import { useAtomLabels } from '../permissions/labels'
import { sizeText, valueText } from './format'

/** The notices of a test or a run, with the engine's message. */
export function Warnings({ warnings }: { warnings: LoadWarning[] }) {
  const t = useT()
  if (warnings.length === 0) return null
  return (
    <div className="banner banner-warn" role="note">
      <strong>{t('load.warnings')}</strong>
      <ul>
        {warnings.map((w, i) => (
          <li key={i}>
            {w.column ? <>{w.column}: </> : null}
            {w.message} <code className="rule">{w.rule}</code>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Rows that do not get in: their row in the file, the column, the value and the reason. What the file says is data. */
export function RejectsTable({ rejects }: { rejects: LoadReject[] }) {
  const t = useT()
  return (
    <div className="table-wrap">
      <table className="load-rejects">
        <thead>
          <tr>
            <th scope="col">{t('load.reject.row')}</th>
            <th scope="col">{t('load.reject.column')}</th>
            <th scope="col">{t('load.reject.value')}</th>
            <th scope="col">{t('load.reject.why')}</th>
          </tr>
        </thead>
        <tbody>
          {rejects.flatMap((r) => [
            ...(r.rule ? [{ column: '', value: null as string | null, message: r.message ?? '', rule: r.rule }] : []),
            ...r.cells,
          ].map((cell, i) => (
            <tr key={`${r.row}.${i}`}>
              <td className="cell-number">{r.row}</td>
              <td dir="auto">{cell.column || t('load.reject.whole_row')}</td>
              <td dir="auto" className="load-value">{cell.value ?? ''}</td>
              <td>{cell.message} <code className="rule">{cell.rule}</code></td>
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  )
}

interface Props {
  preview: LoadPreview
  screen: string
  /** Only whoever can adjust the load on this machine: test with a proposed format. */
  onTry?: (suggestion: LoadSuggestion, format: { date?: string }) => void
}

/** What the test said: the file, what was read, up to 20 converted rows, what was rejected and what is proposed. */
export function PreviewPanel({ preview, screen, onTry }: Props) {
  const t = useT()
  const { language } = useI18n()
  const labels = useAtomLabels()
  const { counts, columns } = preview
  return (
    <section className="load-preview" aria-label={t('load.preview.title')}>
      <h3>{t('load.preview.title')}</h3>
      <p>
        <bdi>{preview.file.name}</bdi> · {sizeText(preview.file.bytes, language)}
        {preview.sheet ? <> · {t('load.preview.sheet', { sheet: preview.sheet })}</> : null}
      </p>
      <p>
        {t('load.preview.counts', { read: counts.read, dropped: counts.dropped, rows: preview.table_rows })} <span className="muted">{t('load.preview.nothing')}</span>
      </p>
      <p className="muted">{t('load.preview.headings', { headings: preview.headings.join(' · ') })}</p>
      <Warnings warnings={preview.warnings} />
      {preview.suggestions.length > 0 ? (
        <div className="banner banner-warn load-suggestions" role="note">
          <strong>{t('load.suggestions')}</strong>
          <ul>
            {preview.suggestions.map((s) => (
              <li key={s.field}>
                <bdi>{s.column}</bdi> · <bdi>{labels.fieldTitle(screen, s.field)}</bdi>: <bdi>{s.message}</bdi> {s.ambiguous ? <strong>{t('load.suggestion.ambiguous')}</strong> : null}
                {s.samples.length > 0 ? <span className="muted"> ({t('load.suggestion.samples', { samples: s.samples.join(' · ') })})</span> : null}
                {onTry ? (
                  <span className="load-try">
                    {s.formats.map((f) => (
                      <button key={f} type="button" onClick={() => onTry(s, { date: f })}>{t('load.suggestion.try', { format: f })}</button>
                    ))}
                    {s.number ? <button type="button" onClick={() => onTry(s, {})}>{t('load.suggestion.try_number')}</button> : null}
                  </span>
                ) : s.formats.length > 0 ? <code>{s.formats.join(' · ')}</code> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {preview.rows.length > 0 ? (
        <div className="table-wrap">
          <table>
            <caption className="muted">{t('load.preview.rows', { n: preview.rows.length })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('load.reject.row')}</th>
                {columns.map((c) => (
                  <th key={c.to} scope="col">
                    <bdi>{labels.fieldTitle(screen, c.to)}</bdi> <span className="muted">(<bdi>{c.from}</bdi>)</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row) => (
                <tr key={row.row}>
                  <td className="cell-number">{row.row}</td>
                  {row.values.map((v, i) => <td key={i} dir="auto" className="load-value">{valueText(v, t('field.boolean.yes'), t('field.boolean.no'))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted">{t('load.preview.no_rows')}</p>}
      {preview.rejects.length > 0 ? (
        <>
          <h4>{t('load.preview.rejects', { n: preview.rejects.length })}</h4>
          <RejectsTable rejects={preview.rejects} />
        </>
      ) : null}
    </section>
  )
}
