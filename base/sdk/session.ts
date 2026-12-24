/**
 * The window's session. The engine hands it to the page when it launches the window, through an inherited channel
 * (a script the window runs before the page, which leaves `window.__VILLAPPS_SESSION__`; on renewal it assigns it again and signals with the `villapps:session` event); it never reads it from a
 * file or from the address, and this template never writes it to disk or to any browser storage.
 */
export interface WindowSession {
  /** Base of the window's door, e.g. `http://127.0.0.1:41234`. */
  door: string
  /** Sent as `Authorization: Bearer <token>`. */
  token: string
  /** The app the session is bound to. */
  app: string
  /** The person's preferred language, if the window knows it (optional). */
  language?: string
  /**
   * The look the person chose for this machine's VillApps windows (`light` or `dark`); absent when the windows follow
   * the system. The page applies it before painting and again with each renewed session.
   */
  theme?: WindowTheme
  /**
   * The person left this app's menu reduced to icons the last time its window was open (`setWindowMenu`). Only the window
   * of another person's app brings it: its browser storage does not persist.
   */
  menu_collapsed?: boolean
}

/** The engine keeps the menu choice of this window (`setWindowMenu`); without it, the page's own storage is all there is. */
export const WINDOW_MENU_CAPABILITY = 'window-menu'

/** A forced look of the windows. "As the system" is the absence of a theme. */
export type WindowTheme = 'light' | 'dark'

declare global {
  // eslint-disable-next-line no-var
  var __VILLAPPS_SESSION__: WindowSession | undefined
  interface Window {
    __VILLAPPS_SESSION__?: WindowSession
  }
}

/** Name of the event with which the window tells the page it renewed the session (`detail` is the new session). */
export const SESSION_EVENT = 'villapps:session'

/** The session if it has the shape the window delivers (door, token and app, as text); otherwise, `null`. */
export function parseWindowSession(value: unknown): WindowSession | null {
  if (!value || typeof value !== 'object') return null
  const session = value as Partial<WindowSession>
  if (typeof session.door !== 'string' || typeof session.token !== 'string' || typeof session.app !== 'string') return null
  const theme = session.theme === 'light' || session.theme === 'dark' ? session.theme : undefined
  return {
    door: session.door.replace(/\/+$/, ''),
    token: session.token,
    app: session.app,
    language: session.language,
    ...(theme ? { theme } : {}),
    ...(session.menu_collapsed === true ? { menu_collapsed: true } : {}),
  }
}

export function readWindowSession(scope: { __VILLAPPS_SESSION__?: WindowSession } = globalThis): WindowSession | null {
  return parseWindowSession(scope.__VILLAPPS_SESSION__)
}

/** Where the event is listened for: `window`. */
export type SessionScope = Pick<Window, 'addEventListener' | 'removeEventListener'>

/**
 * Listens for session renewals: the window assigns `window.__VILLAPPS_SESSION__ = <new session>` and then
 * dispatches `new CustomEvent('villapps:session', { detail: <the same session> })` on `window`. It delivers each valid
 * session (of `app`, if given) and returns how to stop listening. A malformed session, or one from another app, is ignored.
 */
export function onSessionRenewed(
  listener: (session: WindowSession) => void,
  options: { scope?: SessionScope; app?: string } = {},
): () => void {
  const scope = options.scope ?? (globalThis as unknown as Window)
  const handler = (event: Event) => {
    const session = parseWindowSession((event as CustomEvent).detail)
    if (!session || (options.app !== undefined && session.app !== options.app)) return
    listener(session)
  }
  scope.addEventListener(SESSION_EVENT, handler)
  return () => scope.removeEventListener(SESSION_EVENT, handler)
}
