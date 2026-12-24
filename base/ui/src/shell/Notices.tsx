import type { Diagnostic } from '../../../sdk'
import { willPass } from '../../../sdk/errors'
import { useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { LicenseNotice } from '../license/LicenseNotice'
import { PendingNotice } from '../permissions/PendingNotice'

/**
 * The engine's notices: an invalid atom file says the file, the field and the rule, and whether the app carries on
 * with the last valid version. They are read from `GET …/status`, which the engine keeps up to date (the same data as
 * `check`).
 */
export function Notices() {
  const { status, loadError, connection, pendingChanges } = useEngine()
  const t = useT()
  const { problems: messageProblems } = useI18n()
  // "The AI removed something that has data" is no longer just another technical line: it is the notice of changes to
  // confirm.
  const diagnostics: Diagnostic[] = (status?.diagnostics ?? []).filter((d) => d.rule !== 'removal_waits')
  // A notice (`warning`) takes nothing out of service: it goes apart, without saying "last version" or "not available".
  const errors = diagnostics.filter((d) => d.severity !== 'warning')
  const warnings = diagnostics.filter((d) => d.severity === 'warning')
  if (!loadError && connection !== 'down' && diagnostics.length === 0 && pendingChanges.length === 0 && messageProblems.length === 0 && !status?.license) return null
  // The engine's own reason, or that nobody answered: the page's technical text says nothing to the person.
  const unanswered = loadError && willPass(loadError) && (loadError.code === 'unreachable' || loadError.code === 'unexpected_response')
  return (
    <div className="notices">
      {loadError ? (
        <div className="banner banner-error" role="alert">
          <strong>{t('notice.engine')}</strong> {unanswered ? t('notice.unanswered') : loadError.message}
          {willPass(loadError) ? ` ${t('notice.retrying')}` : null}
        </div>
      ) : null}
      {connection === 'down' && !loadError ? (
        <div className="banner banner-warn" role="status">
          {t('notice.disconnected')}
        </div>
      ) : null}
      <LicenseNotice />
      <PendingNotice />
      {errors.length > 0 ? (
        <section className="banner banner-error" role="alert" aria-label={t('notice.files')}>
          <strong>{t('notice.files')}</strong>
          <DiagnosticList items={errors} withState />
        </section>
      ) : null}
      {messageProblems.length > 0 ? (
        <section className="banner banner-warn" role="status" aria-label={t('notice.messages')}>
          <strong>{t('notice.messages')}</strong>
          <ul>
            {messageProblems.map((p) => (
              <li key={p.file} data-code={p.code}>
                <code className="file">{p.file}</code> {t(`notice.messages.${p.code}`, { detail: p.detail })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {warnings.length > 0 ? (
        <section className="banner banner-warn" role="status" aria-label={t('notice.warnings')}>
          <strong>{t('notice.warnings')}</strong>
          <DiagnosticList items={warnings} withState={false} />
        </section>
      ) : null}
    </div>
  )
}

// What limits.json asks for and does not get: the engine's sentence already says it in full, with the file to change, so
// the person reads only that. The code stays on the element.
const SAID_IN_FULL: ReadonlySet<string> = new Set(['limited_by_machine', 'invalid_limits'])

function DiagnosticList({ items, withState }: { items: Diagnostic[]; withState: boolean }) {
  const t = useT()
  return (
    <ul>
      {items.map((d, i) => SAID_IN_FULL.has(d.rule) ? (
        <li key={`${d.file}:${d.field ?? ''}:${d.rule}:${i}`} data-severity={d.severity} data-rule={d.rule}>{d.message}</li>
      ) : (
        <li key={`${d.file}:${d.field ?? ''}:${d.rule}:${i}`} data-severity={d.severity}>
          <code className="file">{d.file}</code>
          {d.field ? (
            <>
              {' '}
              <code className="pointer">{d.field}</code>
            </>
          ) : null}{' '}
          <span>
            {t('notice.rule')} <code className="rule">{d.rule}</code>
          </span>
          {' — '}
          {d.message}
          {withState ? (
            <>
              {' '}
              <em>{d.using_last_valid ? t('notice.using_last_valid') : t('notice.unavailable')}</em>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
