import { onSessionRenewed, type SessionScope, type WindowSession } from '../../sdk'

/**
 * Applies the theme of the window's session: `data-theme` on the root forces light or dark (styles.css); without a theme,
 * the attribute is removed and the page follows the system. It only touches the attribute: it reloads and remounts nothing.
 */
export function applyTheme(session: Pick<WindowSession, 'theme'> | null, root: HTMLElement = document.documentElement): void {
  if (session?.theme) root.dataset.theme = session.theme
  else delete root.dataset.theme
}

/** Applies the theme of the current session and of every renewed session; returns how to stop listening. */
export function followTheme(
  session: WindowSession | null,
  options: { root?: HTMLElement; scope?: SessionScope } = {},
): () => void {
  applyTheme(session, options.root)
  return onSessionRenewed((renewed) => applyTheme(renewed, options.root), {
    scope: options.scope,
    app: session?.app,
  })
}
