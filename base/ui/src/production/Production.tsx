import type { Production } from '../../../sdk'
import { Icon } from '../components/Icon'
import { useT } from '../i18n/I18n'
import { PanelButton } from '../permissions/PanelButton'
import { NavText } from '../shell/NavItem'

/** The app's mode, discreet, at the foot of the menu: it opens the engine screen where the person changes it. */
export function ProductionBadge({ production }: { production: Production | null }) {
  const t = useT()
  if (!production) return null
  return (
    <li className="production-badge" data-mode={production.mode}>
      <PanelButton panel="production" className="nav-link" tip={t(`production.mode.${production.mode}`)}>
        <Icon name={production.mode === 'production' ? 'lock' : 'gear'} /> <NavText>{t(`production.mode.${production.mode}`)}</NavText>
      </PanelButton>
      {production.asked_by_ai ? <small className="muted">{t('production.asked_by_ai')}</small> : null}
    </li>
  )
}

/**
 * What the person must know about production: the AI asks to go back to works (the page only opens the engine
 * screen, where the person decides) and the files that changed in the folder and take no effect.
 */
export function ProductionNotice({ production }: { production: Production | null }) {
  const t = useT()
  if (!production) return null
  const { request, differs, differs_total: total } = production
  const pending = request?.state === 'pending' ? request : null
  if (!pending && total === 0) return null
  return (
    <>
      {pending ? (
        <section className="banner banner-warn works-request" role="status" aria-label={t('production.request.title')}>
          <strong>{t('production.request')}</strong>{' '}
          {pending.note ? <span className="ai-note">{t('production.request.note', { note: pending.note })}</span> : null}{' '}
          <PanelButton panel="production">{t('production.review')}</PanelButton>
        </section>
      ) : null}
      {total > 0 ? (
        <section className="banner production-differs" role="status" aria-label={t('production.differs.title')}>
          {t(total === 1 ? 'production.differs.one' : 'production.differs.other', { n: total })}
          <details>
            <summary>{t('production.differs.show')}</summary>
            <ul>
              {differs.map((d) => (
                <li key={d.path} data-change={d.change}>
                  <code className="file">{d.path}</code> {t(`production.change.${d.change}`)}
                </li>
              ))}
            </ul>
            {total > differs.length ? <p>{t('production.differs.more', { n: total - differs.length })}</p> : null}
          </details>
        </section>
      ) : null}
    </>
  )
}
