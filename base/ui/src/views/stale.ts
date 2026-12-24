import { LOAD_TIMEOUT_MS, STALE_RELOAD_GUARD_MS } from '../../../sdk/timing'

// With a new version published while the window is open the old pieces no longer exist: reloading brings the new ones.

/** Could a piece of the page not be fetched? Also so if the server is down: the browser gives the same error. */
export const isMissingPiece = (error: Error): boolean =>
  /dynamically imported module|importing a module script failed|unable to preload css|not a valid javascript mime type/i.test(error.message)

/** Did this page come from a reload a moment ago? The browser knows: nothing has to be stored. */
function justReloaded(): boolean {
  const navigation = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  return navigation?.type === 'reload' && performance.now() < STALE_RELOAD_GUARD_MS
}

/** The script a page starts with: its name carries the fingerprint of the version. */
const entryOf = (page: Document) => page.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null

/** Does the server answer the page itself, and is it another version? Without that, reloading would lose the one on screen. */
async function newVersion(check: AbortController): Promise<boolean> {
  const timer = setTimeout(() => check.abort(), LOAD_TIMEOUT_MS.min)
  try {
    const response = await fetch(window.location.href, { cache: 'no-store', signal: check.signal })
    if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) return false
    const entry = entryOf(new DOMParser().parseFromString(await response.text(), 'text/html'))
    return entry !== null && entry !== entryOf(document)
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Reloads the page if a piece is missing because there is a new version; not again right after a reload, so it does not loop.
 * Aborting `check` calls it off: whoever left the failed piece may already be typing somewhere else.
 */
export async function reloadIfStale(
  error: Error,
  reloaded: () => boolean = justReloaded,
  reload: () => void = () => window.location.reload(),
  check = new AbortController(),
): Promise<boolean> {
  if (!isMissingPiece(error) || reloaded() || !(await newVersion(check)) || check.signal.aborted) return false
  reload()
  return true
}
