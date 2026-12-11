import { useCallback, useEffect, useRef } from 'react'
import { EngineError, LIVE_POLL_MS, livePollWait } from '../../../sdk'

/** How long a reading is awaited before it is given up as lost, and the least that passes between two. */
const READ_WAIT_MS = 15_000
const MIN_GAP_MS = 1_000

/** Does the person have this page in front of them? */
export const inFront = (page: Document = document): boolean => page.visibilityState === 'visible' && page.hasFocus()

/** A `403` or `404`: the engine does not offer it to the caller; asking again changes nothing. */
export const notOffered = (error: unknown): boolean => error instanceof EngineError && (error.status === 403 || error.status === 404)

/**
 * Asks every so often (whatever `read` answers, in ms), one reading at a time and only while the page is in front; with
 * `holding` it asks even when it is not, because asking is what keeps what was taken. When returning to the page it asks
 * right away, a failure doubles the wait and with `notOffered` it stops until `read` changes. With `read` as `null` it
 * does not ask. Returns how to ask now.
 */
export function useLivePoll(read: ((signal: AbortSignal) => Promise<number>) | null, holding: boolean): () => void {
  const held = useRef(holding)
  held.current = holding
  const now = useRef<() => void>(() => {})
  useEffect(() => {
    if (!read) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let running: AbortController | null = null
    let again = false
    let failures = 0
    let last = -Infinity
    let wait = LIVE_POLL_MS
    const arm = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => void run(), ms)
    }
    const run = async () => {
      clearTimeout(timer)
      if (stopped || running || !(held.current || inFront())) return
      const controller = new AbortController()
      running = controller
      last = Date.now()
      const limit = setTimeout(() => controller.abort(), READ_WAIT_MS)
      try {
        wait = await read(controller.signal)
        failures = 0
      } catch (error) {
        if (notOffered(error)) stopped = true
        failures += 1
      } finally {
        clearTimeout(limit)
        running = null
      }
      if (stopped) return
      arm(again ? 0 : livePollWait(wait, failures))
      again = false
    }
    const wake = () => {
      if (!stopped && !running && inFront()) arm(Math.max(0, last + MIN_GAP_MS - Date.now()))
    }
    now.current = () => {
      if (stopped) return
      if (running) again = true
      else arm(0)
    }
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    arm(0)
    return () => {
      stopped = true
      clearTimeout(timer)
      running?.abort()
      now.current = () => {}
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [read])
  return useCallback(() => now.current(), [])
}
