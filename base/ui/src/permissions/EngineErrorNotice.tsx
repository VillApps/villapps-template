import type { ReactNode } from 'react'
import { isPermissionDenied, type EngineError, type ErrorDetail } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useT } from '../i18n/I18n'
import { isLicenseDenial, licenseRuleKey } from '../license/license'
import { useMyGroup } from './hooks'
import { useAtomLabels } from './labels'
import { PanelButton } from './PanelButton'

/**
 * A problem the engine names: it says it, the rule that failed and, if it is a permission, the atom that was denied.
 */
export function DetailLine({ detail }: { detail: ErrorDetail }) {
  const labels = useAtomLabels()
  const t = useT()
  const license = licenseRuleKey(detail.rule)
  return (
    <>
      {detail.atom ? (
        <>
          <span className="atom-name">{labels.describe(detail.atom)}</span> <code className="atom" data-atom={detail.atom}>{detail.atom}</code>{' '}
        </>
      ) : null}
      {license ? t(license) : detail.message} <code className="rule">{detail.rule}</code>
    </>
  )
}

const PENDING_SOURCE = new Set(['source_pending_connection', 'source_pending_trust'])

/** A source to connect or to trust is handled by whoever is owner, on the engine's Sources screen. */
function OpenSources() {
  // Inside another app (a phone) there are no engine screens: who is looking is not even asked.
  return useEngine().embedded ? null : <OwnerSources />
}

function OwnerSources() {
  const t = useT()
  return useMyGroup() === 'owner' ? <PanelButton panel="sources">{t('source.open')}</PanelButton> : null
}

/**
 * The engine's error as is: its message and each problem with its rule. A `403 permission_denied` also says which atom
 * was denied (the action or the field), with its name in words and its reference, and that the person decides it; if
 * the system license denied it, it says that instead.
 */
export function EngineErrorNotice({ error, children }: { error: EngineError; children?: ReactNode }) {
  const t = useT()
  const denied = isPermissionDenied(error)
  return (
    <div className={denied ? 'banner banner-error permission-denied' : 'banner banner-error'} role="alert" data-code={error.code}>
      <strong>{error.message}</strong>
      {denied && !isLicenseDenial(error) ? <p className="muted">{t('permission.denied')}</p> : null}
      {error.details.length > 0 ? (
        <ul>
          {error.details.map((d, i) => (
            <li key={i}>
              <DetailLine detail={d} />
            </li>
          ))}
        </ul>
      ) : null}
      {error.details.some((d) => PENDING_SOURCE.has(d.rule)) ? <OpenSources /> : null}
      {children}
    </div>
  )
}
