import { useEffect, useRef, useState } from 'react'
import type { LicenseStatus, Me } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { PanelButton } from '../permissions/PanelButton'
import { dismissSeatNotice, licenseProblemKey, licenseWhyKey, offerFor, offerRuleKey, payAddress, seatAddress, seatNoticeDismissed, visibleProblems } from './license'

/**
 * The license notices of a system: not activated, in grace (with the date on which it blocks), expired, without a seat
 * and whatever does not add up. They come from the state the engine gives and are read again on their own when it
 * signals a change; a free app carries no license and shows nothing. The page neither activates nor hands out seats:
 * it only asks to open the engine screen.
 */
export function LicenseNotice() {
  const { status } = useEngine()
  return status?.license ? <LicenseNotices license={status.license} /> : null
}

/** Who is using the page; `null` while it is not known (and then they are not offered administration). */
function useCallerGroup(): Me['group'] | null {
  const { client, appId, status } = useEngine()
  const [group, setGroup] = useState<Me['group'] | null>(null)
  useEffect(() => {
    let cancelled = false
    client
      .me(appId)
      .then((me) => !cancelled && setGroup(me.group))
      .catch(() => !cancelled && setGroup(null))
    return () => {
      cancelled = true
    }
  }, [client, appId, status])
  return group
}

function LicenseNotices({ license }: { license: LicenseStatus }) {
  const t = useT()
  const { language } = useI18n()
  const { appId } = useEngine()
  const group = useCallerGroup()
  const offer = offerFor(license, group === 'owner' || group === 'admins')
  const seatUrl = license.own_seat === 'with' ? seatAddress(license) : null
  const [dismissed, setDismissed] = useState<string | null>(null)
  const seatHidden = seatUrl !== null && (dismissed === seatUrl || seatNoticeDismissed(appId, seatUrl))
  const administers = group === 'owner' || group === 'admins'
  const date = license.blocks_at ? new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(license.blocks_at)) : '—'
  const problems = visibleProblems(license, group === 'owner')
  const help = (who: 'not_activated' | 'no_seat') =>
    administers ? (
      <p>
        {t(`license.${who}.admin`)} <PanelButton panel="people">{t('license.manage')}</PanelButton>
      </p>
    ) : (
      <p>{t(`license.${who}.other`)}</p>
    )
  const ended = license.state === 'grace' || license.state === 'expired'
  return (
    <>
      {license.state === 'not_activated' ? (
        <section className="banner banner-error" role="alert" aria-label={t('license.title')} data-license="not_activated">
          <strong>{t('license.not_activated')}</strong>
          {help('not_activated')}
        </section>
      ) : null}
      {ended ? (
        <section
          className={license.state === 'grace' ? 'banner banner-warn' : 'banner banner-error'}
          role={license.state === 'grace' ? 'status' : 'alert'}
          aria-label={t('license.title')}
          data-license={license.state}
        >
          <strong>{t(licenseWhyKey(license))}</strong> {t(`license.${license.state}`, { date })}
          {license.cause === 'offline' ? <p>{t('license.offline.hint')}</p> : <Pay url={payAddress(license)} where="license.pay.where" open="license.pay.open" />}
        </section>
      ) : null}
      {license.own_seat === 'without' ? (
        <section className="banner banner-warn" role="status" aria-label={t('license.title')} data-license="no_seat">
          <strong>{t('license.no_seat')}</strong>
          {help('no_seat')}
        </section>
      ) : null}
      {offer && offer.state !== 'offered' ? (
        <section className="banner banner-warn" role="status" aria-label={t('license.offer.title')} data-license="offer" data-offer={offer.state}>
          <strong>{t('license.offer.title')}</strong>
          {offer.state === 'ready' ? (
            group === 'owner' ? (
              <p>
                {t('license.offer.ready.owner', { version: offer.version })} <PanelButton panel="people">{t('license.manage')}</PanelButton>
              </p>
            ) : (
              <p>{t('license.offer.ready.admin', { version: offer.version })}</p>
            )
          ) : (
            <p>
              {t('license.offer.failed', { version: offer.version })} {offerRuleKey(offer.rule) ? t(offerRuleKey(offer.rule)!) : (offer.message ?? '')}{' '}
              {offer.rule ? <code className="rule">{offer.rule}</code> : null}
            </p>
          )}
        </section>
      ) : null}
      {seatUrl && !seatHidden ? (
        <section className="banner banner-warn" role="status" aria-label={t('license.seat.title')} data-license="seat_url">
          <strong>{t('license.seat.title')}</strong>
          <p>{t('license.seat.body')}</p>
          <Pay url={seatUrl} where="license.seat.where" open="license.seat.open" />
          <button
            type="button"
            onClick={() => {
              dismissSeatNotice(appId, seatUrl)
              setDismissed(seatUrl)
            }}
          >
            {t('license.seat.dismiss')}
          </button>
        </section>
      ) : null}
      {problems.length > 0 ? (
        <section className="banner banner-warn" role="status" aria-label={t('license.problems')} data-license="problems">
          <strong>{t('license.problems')}</strong>
          <ul>
            {problems.map((p) => {
              const key = licenseProblemKey(p.rule)
              return (
                <li key={p.rule}>
                  {key ? t(key) : p.message} <code className="rule">{p.rule}</code>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </>
  )
}

/**
 * Where to pay. The engine window does not open outside pages (it denies every new window): the button tries it, for
 * whoever uses the page in a browser, and if it did not open it copies the address and says so. The address is always
 * in view, to copy by hand.
 */
function Pay({ url, where, open: openKey }: { url: string | null; where: string; open: string }) {
  const t = useT()
  const [notice, setNotice] = useState<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  if (!url) return null
  const open = async () => {
    const opened = window.open(url, '_blank')
    if (opened) {
      opened.opener = null
      return
    }
    let key = 'license.pay.copied'
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      key = 'license.pay.by_hand'
    }
    if (mounted.current) setNotice(t(key))
  }
  return (
    <p>
      {t(where)} <code className="pay-url">{url}</code>{' '}
      <button type="button" onClick={() => void open()}>
        {t(openKey)}
      </button>
      {notice ? <span role="status"> {notice}</span> : null}
    </p>
  )
}

/** On a capture screen: why the license does not offer some of its actions. */
export function LicenseBlockNote({ block }: { block: 'not_activated' | 'expired' | 'no_seat' }) {
  const t = useT()
  return (
    <p className="muted license-block" role="note" data-license-block={block}>
      {t(`license.block.${block}`)}
    </p>
  )
}
