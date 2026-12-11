import { PAGE_LIVE_KINDS, type LiveRequest } from '../../../sdk'
import { useAiPerson } from '../ai-person/AiPerson'
import { may } from '../capture/allowed'
import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { useT } from '../i18n/I18n'
import { licenseBlock } from '../license/license'
import { useAtomLabels } from '../permissions/labels'
import { useLive } from './Live'

/**
 * The live capture card: who asks for it, what, in which field and of which record. "Attend" takes it and opens its
 * form; what this page cannot capture (a reading, a scan, an own screen) it says so and only lets it be denied. With a
 * form open it takes nothing.
 */
export function LiveNotice() {
  const { requests, notice, dismiss } = useLive()
  const t = useT()
  if (requests.length === 0 && notice === null) return null
  return (
    <section className="banner banner-ai live-requests" role="status" aria-label={t('live.title')}>
      {notice !== null ? (
        <p>
          {notice}{' '}
          <button type="button" onClick={dismiss}>
            {t('live.dismiss')}
          </button>
        </p>
      ) : null}
      {requests.length > 0 ? (
        <>
          <strong>{t('live.title')}</strong>
          <details open={requests.length <= 3}>
            <summary>{t('live.show', { n: requests.length })}</summary>
            <ul>
              {requests.map((request) => (
                <LiveLine key={request.id} request={request} />
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </section>
  )
}

/** Why this page cannot attend it, as a text key; `null` if it can. */
function useBlocked(request: LiveRequest): string | null {
  const { grants, status } = useEngine()
  const { bridge } = useAiPerson()
  const index = useAtomIndex()
  if (!PAGE_LIVE_KINDS.includes(request.kind)) return 'live.only_phone'
  const entry = index.screens.get(request.screen)
  if (!entry || bridge.isOwnView(entry.id) || !screenOf(entry)?.fields?.some((f) => f.name === request.field)) return 'live.not_here'
  if (!may(entry, request.record === null ? 'create' : 'edit')) {
    const block = licenseBlock(status?.license)
    return block ? `license.block.${block}` : 'live.not_allowed'
  }
  return grants.deniedFields(entry.id).includes(request.field) ? 'live.not_allowed' : null
}

function LiveLine({ request }: { request: LiveRequest }) {
  const { attend, decline, busy } = useLive()
  const t = useT()
  const labels = useAtomLabels()
  const blocked = useBlocked(request)
  const who = `live.from.${request.to === 'owner' ? 'own' : 'owner'}`
  return (
    <li data-live={request.id}>
      <span>
        {request.client ? t(`${who}_named`, { name: request.client }) : t(who)} · {t('live.asks', { what: t(`live.kind.${request.kind}`) })}
      </span>{' '}
      <span>{t('live.where', { field: labels.fieldTitle(request.screen, request.field), screen: labels.screenTitle(request.screen) })}</span>{' '}
      <small className="muted">{request.record === null ? t('live.record_new') : t('live.record', { id: request.record })}</small>{' '}
      {blocked ? (
        <span className="muted" data-live-blocked>
          {t(blocked)}{' '}
        </span>
      ) : (
        <>
          <button type="button" className="primary" onClick={() => void attend(request)} disabled={busy !== null}>
            {t(busy === request.id ? 'live.opening' : 'live.accept')}
          </button>{' '}
        </>
      )}
      <button type="button" onClick={() => void decline(request)} disabled={busy !== null}>
        {t('live.decline')}
      </button>
    </li>
  )
}
