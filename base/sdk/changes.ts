import type { EngineClient } from './client'
import { EngineError } from './errors'
import { SILENT_AFTER_HEARTBEATS } from './timing'
import type { ChangeEvent } from './types'

export type ChangeStatus = 'connecting' | 'live' | 'down'

export interface ChangeHandlers {
  /** One or several tables changed (only those the listener can read) and/or the atoms. */
  onChange(event: ChangeEvent): void
  /**
   * Everything the page shows must be re-read: the engine no longer has the notices since `Last-Event-ID`, or the stream
   * was opened without a `Last-Event-ID` that proves continuity (the first time, or after a cut before seeing any notice:
   * heartbeats carry no id), and something may have changed without anyone being notified.
   */
  onResync(): void
  /** The stream is live (once each time it opens, after its `onResync` if it asks for one), reconnecting or down. */
  onStatus?(status: ChangeStatus): void
}

export interface WatchOptions {
  /** How often the engine sends a heartbeat (`limits.heartbeat_s`); it reconnects after two without hearing anything. */
  heartbeatSeconds?: number
  /** Wait between retries, in ms: grows from `min` to `max`. */
  retryMs?: { min: number; max: number }
  /** Wait between attempts after a permanent rejection (400, 403 or 404: app removed or no read permission), in ms (60 s by default). */
  rejectedRetryMs?: number
}

/**
 * Follows the changes stream of an app and reconnects by itself: with `Last-Event-ID` if it has already seen a notice (the engine replays
 * what was missed or notifies `resync`), and if the stream goes silent (neither event nor heartbeat in twice the heartbeat) it closes it and opens
 * it again. Whenever the stream is opened without `Last-Event-ID` there is nobody to prove that nothing was lost, so it asks
 * to re-read everything (`onResync`) once. If the client's session is renewed, it reopens the stream with the new one without going through
 * «down». On coming back to the page or to the network, a stream that is down or silent is reopened at once. Returns the function that stops it.
 */
export function watchChanges(client: EngineClient, app: string, handlers: ChangeHandlers, options: WatchOptions = {}): () => void {
  const heartbeatMs = (options.heartbeatSeconds ?? 15) * 1000
  const retry = options.retryMs ?? { min: 500, max: 10_000 }
  let stopped = false
  let controller: AbortController | null = null
  let lastEventId: string | null = null
  let attempt = 0
  let renewed = false
  let rejected = false
  let returned = false
  let lastHeard = 0
  let recovery: ReturnType<typeof setTimeout> | undefined
  let lastRecovery = -Infinity
  let pause = 0

  let wake: (() => void) | null = null
  // With another session, the stream opened with the old one is no longer useful: it is cut (or the wait of a retry is woken up) and
  // reopened immediately with the new one and the same `Last-Event-ID`.
  const offRenewal = client.onSessionChange(() => {
    renewed = true
    controller?.abort()
    wake?.()
  })

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        wake = null
        resolve()
      }
      const timer = setTimeout(done, ms)
      wake = done
    })

  // If the listener fails, everything is re-read so nothing is lost: once per burst and, while it keeps failing, further and further apart.
  const deliver = (handle: () => void) => {
    try {
      handle()
    } catch (error) {
      console.error('[villapps] falló al atender un aviso del motor; se vuelve a leer todo:', error)
      if (recovery !== undefined) return
      const since = Date.now() - lastRecovery
      pause = since > 2 * Math.max(retry.min, pause) ? 0 : Math.min(retry.max, Math.max(retry.min, pause * 2))
      recovery = setTimeout(() => {
        recovery = undefined
        lastRecovery = Date.now()
        deliver(() => handlers.onResync())
      }, Math.max(0, pause - since))
    }
  }

  const comeBack = () => {
    const waiting = wake !== null
    if (stopped || (!waiting && Date.now() - lastHeard < heartbeatMs * SILENT_AFTER_HEARTBEATS)) return
    returned = true
    attempt = 0
    if (waiting) wake?.()
    else controller?.abort()
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') comeBack()
  }
  globalThis.document?.addEventListener('visibilitychange', onVisible)
  globalThis.window?.addEventListener('online', comeBack)

  const run = async () => {
    while (!stopped) {
      controller = new AbortController()
      const current = controller
      if (renewed) attempt = 0
      renewed = false
      returned = false
      rejected = false
      handlers.onStatus?.('connecting')
      let watchdog: ReturnType<typeof setTimeout> | undefined
      const arm = () => {
        clearTimeout(watchdog)
        lastHeard = Date.now()
        watchdog = setTimeout(() => current.abort(), heartbeatMs * 2)
      }
      try {
        arm()
        const opened = () => {
          // The engine answered and the stream is open: live, even if no notice has arrived yet.
          arm()
          if (lastEventId === null) handlers.onResync()
          handlers.onStatus?.('live')
        }
        for await (const event of client.streamChanges(app, { lastEventId, signal: current.signal, onOpen: opened })) {
          arm()
          attempt = 0
          if (event.id) lastEventId = event.id
          if (event.event === 'change') deliver(() => handlers.onChange(event.data as ChangeEvent))
          else if (event.event === 'resync') {
            const seq = (event.data as { seq?: number } | null)?.seq
            if (typeof seq === 'number') lastEventId = String(seq)
            deliver(() => handlers.onResync())
          }
        }
      } catch (error) {
        // It reconnects below: a cut, an expired session or heartbeat silence are the same for whoever is listening.
        // A removed app, or one without read permission, will not fix itself soon: keep trying (it may be reinstalling), but far apart.
        rejected = error instanceof EngineError && [400, 403, 404].includes(error.status)
      } finally {
        clearTimeout(watchdog)
        // An attempt that ends never leaves its request open.
        current.abort()
      }
      if (stopped) return
      if (renewed) continue
      handlers.onStatus?.('down')
      if (returned) continue
      const wait = rejected ? (options.rejectedRetryMs ?? 60_000) : Math.min(retry.max, retry.min * 2 ** attempt)
      attempt += 1
      await sleep(wait)
    }
  }

  void run()

  return () => {
    stopped = true
    clearTimeout(recovery)
    offRenewal()
    globalThis.document?.removeEventListener('visibilitychange', onVisible)
    globalThis.window?.removeEventListener('online', comeBack)
    controller?.abort()
    wake?.()
  }
}
