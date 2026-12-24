import type { EngineClient } from './client'
import { EngineError } from './errors'
import type { components } from './schema'

type S = components['schemas']

/** A notice (`Notice` of the contract): which screen and record, what happened or who sent it, and its ready-made text. */
export type Notice = S['Notice']
/** Who can be notified about a record: `owner` or `person:<account>`, with their name (it is text, not instructions). */
export type NoticeRecipient = S['NoticeRecipientList']['recipients'][number]
/** What happened with each recipient of a manual notice: `sent`, `not_visible`, `self` or `unknown`. */
export type NoticeResult = S['NoticeResults']['results'][number]
/** A manual notice: the record, to whom (1 to 50) and an optional text of up to 140 characters. */
export type NoticeRequest = S['NoticeRequest']

/** `stopped`: the engine rejected the stream for good (no access, no notices capability) and it is no longer retried. */
export type NoticeStatus = 'connecting' | 'live' | 'down' | 'stopped'

export interface NoticeHandlers {
  /** A notice arrived for the listener (from the screens and records it sees). */
  onNotice(notice: Notice): void
  /** The stream is live, reconnecting or down. */
  onStatus?(status: NoticeStatus): void
  /** Why the stream dropped or stopped: the engine's `EngineError` (403, 404…) or the network's. */
  onError?(error: unknown): void
}

export interface WatchNoticesOptions {
  /** From which notice to continue (its `id`): those stored after that one arrive first. Without it, only the new ones:
   * it starts from the newest notice the caller sees (to replay from there after a drop) or, if it sees none, from now.
   * Old notices are never replayed as new ones. */
  after?: number
  /** How often the engine sends a heartbeat (`limits.heartbeat_s`); it reconnects after two with no news. */
  heartbeatSeconds?: number
  /** Wait between retries, in ms: it grows from `min` to `max`. */
  retryMs?: { min: number; max: number }
}

/**
 * Follows the caller's notice stream (`GET …/notices/stream`, one per person) and reconnects by itself: on return it
 * requests those stored after the last one it saw (`after`), so a drop does not lose notices from the last 7 days. If
 * the stream goes quiet (neither notice nor heartbeat within twice the heartbeat) it closes it and opens it again; if
 * the client's session is renewed, it reopens it with the new one. Each failure reaches `onError`; if the engine
 * rejects the stream for good (400, 403, 404) it does not retry and reports `stopped`. Returns the function that stops it.
 */
export function watchNotices(client: EngineClient, app: string, handlers: NoticeHandlers, options: WatchNoticesOptions = {}): () => void {
  const heartbeatMs = (options.heartbeatSeconds ?? 15) * 1000
  const retry = options.retryMs ?? { min: 500, max: 10_000 }
  let stopped = false
  let controller: AbortController | null = null
  let after: number | null = options.after ?? null
  // It was opened without `after` and seeing no notice: everything it sees afterwards is new.
  let fromNow = false
  let attempt = 0
  let renewed = false
  let wake: (() => void) | null = null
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

  const run = async () => {
    while (!stopped) {
      controller = new AbortController()
      const current = controller
      if (renewed) attempt = 0
      renewed = false
      handlers.onStatus?.('connecting')
      let watchdog: ReturnType<typeof setTimeout> | undefined
      const arm = () => {
        clearTimeout(watchdog)
        watchdog = setTimeout(() => current.abort(), heartbeatMs * 2)
      }
      try {
        if (after === null && !fromNow) {
          // Without `after`, the starting point is the newest notice the caller sees (the engine trims before
          // counting); if it sees none, the stream opens without `after`: from now, replaying nothing.
          after = (await client.listNotices(app, 1))[0]?.id ?? null
          fromNow = after === null
        } else if (after === null) {
          // A drop before the first notice, when on opening it saw none: those it sees now came out after opening
          // (while it was down). They are delivered from oldest to newest and it continues from the last one.
          const missed = (await client.listNotices(app, 200)).reverse()
          for (const n of missed) {
            if (stopped) return
            after = n.id
            handlers.onNotice(n)
          }
        }
        arm()
        const opened = () => {
          arm()
          handlers.onStatus?.('live')
        }
        for await (const event of client.streamNotices(app, { after, signal: current.signal, onOpen: opened })) {
          arm()
          attempt = 0
          if (event.event !== 'notice') continue
          const notice = event.data as Notice
          // A notice already seen (the engine replays from `after`) is not delivered twice.
          if (after !== null && notice.id <= after) continue
          after = notice.id
          handlers.onNotice(notice)
        }
      } catch (error) {
        // Our own abort (stop, renewed session) is not a failure; the heartbeat one is reported and it reconnects.
        if (!stopped && !renewed) handlers.onError?.(error)
        if (!stopped && !renewed && error instanceof EngineError && [400, 403, 404].includes(error.status)) {
          handlers.onStatus?.('stopped')
          return
        }
      } finally {
        clearTimeout(watchdog)
        // An attempt that ends never leaves its request open.
        current.abort()
      }
      if (stopped) return
      if (renewed) continue
      handlers.onStatus?.('down')
      const wait = Math.min(retry.max, retry.min * 2 ** attempt)
      attempt += 1
      await sleep(wait)
    }
  }

  void run()

  return () => {
    stopped = true
    offRenewal()
    controller?.abort()
  }
}

/** The notice operations bound to an app. */
export interface NoticesApi {
  /** The caller's recent notices (up to 200; 50 without `limit`), newest first. */
  list(limit?: number): Promise<Notice[]>
  /** Sends a manual notice about a record; answers, per recipient, whether it went out. */
  send(request: NoticeRequest): Promise<NoticeResult[]>
  /** Who can be notified about that record (those who see it, excluding the caller). */
  recipients(screen: string, record: number): Promise<NoticeRecipient[]>
  /** Follows the caller's notice stream (see `watchNotices`). */
  watch(handlers: NoticeHandlers, options?: WatchNoticesOptions): () => void
}

export function notices(client: EngineClient, app: string): NoticesApi {
  return {
    list: (limit) => client.listNotices(app, limit),
    send: (request) => client.sendNotice(app, request),
    recipients: (screen, record) => client.listNoticeRecipients(app, screen, record),
    watch: (handlers, options) => watchNotices(client, app, handlers, options),
  }
}

/** The rule with which the engine rejected a manual notice (`notice_limit`, `notices_off`, `notice_text_too_long`…), or `null`. */
export { functionRule as noticeRule } from './functions'
