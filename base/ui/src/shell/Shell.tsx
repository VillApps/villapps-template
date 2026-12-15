import { useMemo } from 'react'
import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { UndoNotice } from '../activity/UndoNotice'
import { usePersonHost } from '../ai-person/AiPerson'
import type { Place } from '../ai-person/bridge'
import { ProposalNotice } from '../ai-person/ProposalNotice'
import { LiveNotice } from '../live/LiveNotice'
import { ProductionBadge, ProductionNotice } from '../production/Production'
import { useProduction } from '../production/useProduction'
import { ActivityView, ACTIVITY_ROUTE } from '../activity/ActivityView'
import { CaptureScreen } from '../capture/CaptureScreen'
import { ErrorBoundary } from '../ErrorBoundary'
import { Icon } from '../components/Icon'
import { BrandProvider, ClientBrand, VillAppsMark } from '../brand/Brand'
import { LayoutsProvider } from '../layout/layouts'
import { MapSessionProvider } from '../map/background'
import { hasView, isAppScreen } from '../views/find'
import { ViewHost } from '../views/ViewHost'
import { appMenu, firstScreen, mainMenu, usable, type VisibleEntry } from './menu'
import { LoadsView, LOADS_ROUTE } from '../loads/LoadsView'
import { useLoadsAvailable } from '../loads/useLoads'
import { Notices } from './Notices'
import { HomeView, HOME_ROUTE } from './Home'
import { PendingBadge, PendingFailure, PendingProvider, usePending } from './pending'
import { PanelButton } from '../permissions/PanelButton'
import { useHashRoute } from './useHashRoute'
import { PIECES_CAPABILITY, type AppDefinition } from '../../../sdk'

/**
 * The foot of the menu: the access to the engine's Messages screen. It is drawn only if the engine says it can open that
 * panel (`messages-panel`; the older `messages` capability does not tell it) and the page is not inside another app.
 */
function MessagesFoot() {
  const { info, embedded } = useEngine()
  const t = useT()
  if (embedded || !info?.capabilities.includes(MESSAGES_PANEL_CAPABILITY)) return null
  return (
    <div className="sidebar-foot">
      <PanelButton panel="messages" className="nav-link">
        <Icon name="document" /> {t('messages.title')}
      </PanelButton>
    </div>
  )
}

const MESSAGES_PANEL_CAPABILITY = 'messages-panel'

/** The shell: the menu derived from what was granted, the engine's notices and the open screen. */
export function Shell() {
  const { app, atoms, info, loading } = useEngine()
  const index = useAtomIndex()
  const { text } = useI18n()
  const t = useT()
  const [route, navigate] = useHashRoute()
  const menu = useMemo(() => appMenu(index.menus, index.screens), [index])
  const appDefinition = index.appAtom?.definition as unknown as AppDefinition | undefined
  const startScreen = appDefinition?.home && usable(index.screens.get(appDefinition.home)) ? index.screens.get(appDefinition.home)!.id : null
  // The home page exists if the app's menu declares it; it is the start when `app.json` does not name a screen.
  const hasHome = mainMenu(index.menus)?.home !== undefined && (info?.capabilities.includes(PIECES_CAPABILITY) ?? false)
  const home = startScreen ?? (hasHome ? null : firstScreen(menu))
  // Activity belongs to the base and not to the app: it is neither in its menu nor in its screens, but every app has
  // it.
  const activity = route === ACTIVITY_ROUTE
  // Loads too: they are offered only if the app has any that this person can use.
  const hasLoads = useLoadsAvailable()
  const loadsOpen = route === LOADS_ROUTE
  const named = !activity && !loadsOpen && route && index.screens.has(route) ? index.screens.get(route)!.id : null
  const onHome = hasHome && !activity && !loadsOpen && named === null && (route === HOME_ROUTE || home === null)
  const current = activity || loadsOpen || onHome ? null : (named ?? home)

  const production = useProduction()

  // The AI with the person: where it can take them and where they are.
  const showable = useMemo(() => new Set(menu.flatMap((entry) => (entry.items ? entry.items.map((leaf) => leaf.screen) : [entry.screen!]))), [menu])
  const currentEntry = current ? index.screens.get(current) : undefined
  const currentScreen = usable(currentEntry) ? screenOf(currentEntry) : null
  const isOwnView = (id: string) => (isAppScreen(id) && screenOf(index.screens.get(id))?.view === 'custom') || hasView(id)
  const place: Place = activity
    ? { kind: 'view', route, view: 'activity', title: t('activity.title') }
    : onHome
      ? { kind: 'view', route, view: 'home', title: t('home.title') }
    : current && currentScreen
      ? { kind: isOwnView(current) ? 'own_view' : 'screen', route, screen: current, title: text(currentScreen.title) }
      : { kind: 'other', route }
  usePersonHost({ place, navigate, menu: showable, canShow: (id) => usable(index.screens.get(id)) && screenOf(index.screens.get(id)) !== null, isOwnView, viewRoute: (view) => (view === 'activity' ? ACTIVITY_ROUTE : hasHome ? HOME_ROUTE : '') })

  return (
    <PendingProvider current={current} navigate={navigate}>
    <LayoutsProvider>
    <BrandProvider>
    <div className="shell">
      <nav className="sidebar" aria-label={t('shell.menu')}>
        <VillAppsMark />
        <ClientBrand />
        <div className="brand">{text(app?.title ?? appDefinition?.title) || t('shell.app')}</div>
        <ul>
          {hasHome ? (
            <li>
              <a href={`#/${encodeURIComponent(HOME_ROUTE)}`} aria-current={onHome ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(HOME_ROUTE) }}>
                <Icon name="home" /> {t('home.title')}
              </a>
            </li>
          ) : null}
          {menu.map((entry, i) => (
            <MenuItem key={i} entry={entry} current={current} navigate={navigate} />
          ))}
        </ul>
        <PendingFailure />
        <ul className="sidebar-base">
          {hasLoads || loadsOpen ? (
            <li>
              <a href={`#/${encodeURIComponent(LOADS_ROUTE)}`} aria-current={loadsOpen ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(LOADS_ROUTE) }}>
                <Icon name="folder" /> {t('load.title')}
              </a>
            </li>
          ) : null}
          <li>
            <a href={`#/${encodeURIComponent(ACTIVITY_ROUTE)}`} aria-current={activity ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(ACTIVITY_ROUTE) }}>
              <Icon name="report" /> {t('activity.title')}
            </a>
          </li>
          <li>
            {/* Permissions belong to the person and live on an engine screen: here it is only asked to open it. */}
            <PanelButton panel="grants" className="nav-link">
              <Icon name="lock" /> {t('permissions.title')}
            </PanelButton>
          </li>
          <li>
            {/* The map of the project is drawn and corrected on an engine screen: here it is only asked to open it. */}
            <PanelButton panel="blueprint" className="nav-link">
              <Icon name="table" /> {t('blueprint.title')}
            </PanelButton>
          </li>
          <ProductionBadge production={production} />
        </ul>
        <MessagesFoot />
      </nav>
      <main className="content">
        <Notices />
        <div className="notices notices-ai">
          <LiveNotice />
          <ProductionNotice production={production} />
          <UndoNotice />
          <ProposalNotice />
        </div>
        {loading ? (
          <p className="muted">{t('list.loading')}</p>
        ) : activity ? (
          // If it fails, it fails here: the app's menu and screens carry on.
          <ErrorBoundary name="activity">
            <ActivityView />
          </ErrorBoundary>
        ) : onHome ? (
          <HomeView navigate={navigate} />
        ) : loadsOpen ? (
          <ErrorBoundary name="loads">
            <LoadsView />
          </ErrorBoundary>
        ) : current ? <ScreenHost id={current} /> : <p className="muted empty">{t('shell.nothing')}</p>}
        {!loading && atoms.length === 0 ? <p className="muted">{t('shell.no_atoms')}</p> : null}
      </main>
    </div>
    </BrandProvider>
    </LayoutsProvider>
    </PendingProvider>
  )
}

function MenuItem({ entry, current, navigate }: { entry: VisibleEntry; current: string | null; navigate: (id: string) => void }) {
  const { text } = useI18n()
  if (entry.items) {
    return (
      <li className="group">
        <span className="group-label">
          <Icon name={entry.icon} /> {text(entry.label)}
        </span>
        <ul>
          {entry.items.map((leaf) => (
            <li key={leaf.screen} className="menu-leaf">
              <a href={`#/${encodeURIComponent(leaf.screen)}`} aria-current={leaf.screen === current ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(leaf.screen) }}>
                <Icon name={leaf.icon} /> {text(leaf.label)}
              </a>
              <PendingBadge screen={leaf.screen} />
            </li>
          ))}
        </ul>
      </li>
    )
  }
  return (
    <li className="menu-leaf">
      <a href={`#/${encodeURIComponent(entry.screen!)}`} aria-current={entry.screen === current ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(entry.screen!) }}>
        <Icon name={entry.icon} /> {text(entry.label)}
      </a>
      <PendingBadge screen={entry.screen!} />
    </li>
  )
}

function ScreenHost({ id }: { id: string }) {
  const index = useAtomIndex()
  const { status } = useEngine()
  const t = useT()
  const { openWith } = usePending()
  const entry = index.screens.get(id)
  if (!entry) return <p className="banner banner-warn">{t('screen.unknown', { id })}</p>
  if (entry.state === 'unavailable') {
    const why = (status?.diagnostics ?? []).filter((d) => d.atom === entry.ref)
    return (
      <div className="banner banner-error" role="alert">
        <strong>{t('screen.unavailable', { id: entry.id })}</strong>
        <ul>
          {why.map((d, i) => (
            <li key={i}>
              <code>{d.file}</code> <code>{d.field ?? ''}</code> {d.message} <code className="rule">{d.rule}</code>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  if (!entry.granted) return <p className="banner banner-warn">{t('screen.not_granted', { id })}</p>
  const screen = screenOf(entry)
  if (!screen) return <p className="banner banner-warn">{t('screen.unknown', { id })}</p>
  // If the screen's file changes, or another is opened, its error boundary is re-armed: what failed in one does not
  // stay stuck to the next (two files can have the same fingerprint).
  const resetKey = `${entry.id}:${entry.fingerprint}`
  const opened = openWith?.screen === entry.id ? openWith : null
  return (
    <ErrorBoundary name={`screen ${entry.id}`} resetKey={resetKey}>
      <MapSessionProvider key={entry.id}>
      {(isAppScreen(entry.id) && screen.view === 'custom') || hasView(entry.id) ? <div data-own-view style={{ display: 'contents' }}><ViewHost screenId={entry.id} screen={screen} resetKey={resetKey} /></div> : <CaptureScreen key={entry.id} entry={entry} screen={screen} initialDrafts={opened?.drafts} />}
      </MapSessionProvider>
    </ErrorBoundary>
  )
}
