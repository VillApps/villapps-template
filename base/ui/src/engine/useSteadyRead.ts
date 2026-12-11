import { useEffect, useRef } from 'react'

/** How long, in ms, a read that does not answer is waited for before letting the next one through. */
export const READ_WAIT_MS = 15_000

/** Resolves when `promise` finishes, well or badly, or after `READ_WAIT_MS`. */
export function settledOrLate(promise: Promise<unknown>): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, READ_WAIT_MS)
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    promise.then(done, done)
  })
}

/**
 * Runs `read` on mount and when `version` changes, without piling up reads: one at a time and at most one every `minMs`. The
 * notices that arrive in the meantime ask for just one more read; even if they never stop arriving, what was read is applied and reading
 * continues. A read that does not answer does not stop the others: after `READ_WAIT_MS` the next one goes through, and with it what
 * the hung one brings later no longer counts. `read` handles its own result and error; if `alive()` is false, it no longer concerns anyone.
 */
export function useSteadyRead(read: ((alive: () => boolean) => Promise<void>) | null, version: unknown, minMs: number): void {
  const ask = useRef<(() => void) | null>(null)
  const wait = useRef(minMs)
  wait.current = minMs
  useEffect(() => {
    if (!read) return
    let dead = false
    let busy = false
    let again = false
    let last = 0
    let turn = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = () => {
      timer = undefined
      busy = true
      last = Date.now()
      const mine = ++turn
      void settledOrLate(read(() => !dead && mine === turn)).then(() => {
        busy = false
        if (again && !dead) schedule()
      })
    }
    const schedule = () => {
      if (busy) {
        again = true
        return
      }
      again = false
      timer ??= setTimeout(run, Math.max(0, last + wait.current - Date.now()))
    }
    ask.current = schedule
    run()
    return () => {
      dead = true
      ask.current = null
      clearTimeout(timer)
    }
  }, [read])
  const seen = useRef(version)
  useEffect(() => {
    if (Object.is(seen.current, version)) return
    seen.current = version
    ask.current?.()
  }, [version])
}
