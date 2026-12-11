import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { Icon } from '../components/Icon'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { usable } from './menu'
import { countText, PendingBadge, usePending } from './pending'
import type { AppDefinition } from '../../../sdk'

/** The home page route: it is not an app screen, so it clashes with none. */
export const HOME_ROUTE = 'base:home'

/** The home page: the accesses the app's menu declares and what awaits whoever looks at it. */
export function HomeView({ navigate }: { navigate: (id: string) => void }) {
  const { app } = useEngine()
  const index = useAtomIndex()
  const { text } = useI18n()
  const t = useT()
  const { home, error, openPending } = usePending()
  const definition = index.appAtom?.definition as unknown as AppDefinition | undefined
  const canOpen = (screen: string) => usable(index.screens.get(screen)) && screenOf(index.screens.get(screen)) !== null
  const accesses = home?.accesses.filter((a) => canOpen(a.screen)) ?? []
  const waiting = home?.pending.filter((p) => p.count !== 0 && canOpen(p.screen)) ?? []

  return (
    <div className="home">
      <header className="screen-header">
        <h1>{text(app?.title ?? definition?.title) || t('shell.app')}</h1>
      </header>
      {error ? <EngineErrorNotice error={error} /> : home === null ? <p className="muted">{t('list.loading')}</p> : (
        <div className="home-body">
          {accesses.length > 0 ? (
            <section aria-labelledby="home-accesses">
              <h2 id="home-accesses">{t('home.accesses')}</h2>
              <ul className="home-accesses">
                {accesses.map((a) => (
                  <li key={a.screen}>
                    <a
                      className="home-access"
                      href={`#/${encodeURIComponent(a.screen)}`}
                      onClick={(e) => {
                        e.preventDefault()
                        navigate(a.screen)
                      }}
                    >
                      <Icon name={a.icon ?? undefined} /> <span>{a.label}</span>
                    </a>
                    <PendingBadge screen={a.screen} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="home-pending" className="home-pending">
            <h2 id="home-pending">{t('home.pending')}</h2>
            {waiting.length === 0 ? (
              <p className="muted">{t('home.nothing')}</p>
            ) : (
              <ul>
                {waiting.map((p) => (
                  <li key={p.screen}>
                    <button type="button" onClick={() => openPending(p.screen)}>
                      <span>{p.title}</span> {p.count === null ? <small>{t('home.uncounted')}</small> : <strong><bdi>{countText(p.count)}</bdi></strong>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
