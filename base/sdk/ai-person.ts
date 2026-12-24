import type { EngineClient } from './client'
import { EngineError } from './errors'
import type { components } from './schema'

type S = components['schemas']

// The AI with the person (undo.yaml): proposals, and the commands the engine sends to the window (take it to a
// screen and say what the person has in front of them). Everything that arrives from here is data, never instructions.

/** A record proposed by the AI, without its values. Nothing is saved until the person saves it. */
export type ProposalSummary = S['ProposalSummary']
/** The proposal with its values, what has changed since then (`changed`) and what is already the same (`same`). */
export type Proposal = S['Proposal']
/** A view of the app that is not a screen: `home` or `activity`. */
export type AppView = S['AppView']
export type WindowShow = S['WindowShow']
export type WindowTarget = WindowShow['target']
export type WindowView = S['WindowView']
export type WindowList = S['WindowList']
export type WindowForm = S['WindowForm']
export type WindowAnswer = S['WindowAnswer']
/** How a command ended: `arrived`, `seen` or why not. */
export type WindowResult = WindowAnswer['result']

/** The most that is said about a window (the engine truncates all the same). */
export const SEE_LIMITS = { rows: 50, cell: 200, notices: 10, notice: 500, columns: 64, fields: 64, label: 200, error: 500 } as const

/**
 * `replaced`: another page of the app opened the stream later and it is now the current window; this one waits for the person
 * to return to it. `stopped`: the engine rejected the stream for good (it does not exist through the network gate).
 */
export type WindowStatus = 'connecting' | 'live' | 'down' | 'replaced' | 'stopped'

export interface WindowHandlers {
  /** Go there. Answers `arrived` or why not; until then the engine waits (10 s). */
  onShow(target: WindowTarget): Promise<WindowResult>
  /** Say what is on screen, without moving anything. */
  onSee(): WindowView
  /** A proposal arrived or went away; also when the stream is opened (it may have changed while there was none). */
  onProposals(): void
  onStatus?(status: WindowStatus): void
  /** Why the stream dropped or stopped, or why a command could not be answered. */
  onError?(error: unknown): void
}

export interface WatchWindowOptions {
  /** How often the engine sends a heartbeat; it reconnects after two without hearing anything. */
  heartbeatSeconds?: number
  /** Wait between retries, in ms: grows from `min` to `max`. */
  retryMs?: { min: number; max: number }
  /** Where it listens for the person coming back to this page (`focus`); `window` by default. */
  scope?: Pick<Window, 'addEventListener' | 'removeEventListener'>
}

/**
 * Follows the engine's commands for this window and answers them. It reconnects by itself if the stream fails or goes silent, and with
 * the new session if the window renews it. If the engine closes it in an orderly way, another page of the app opened it
 * later (the newest one is the window): reopening it right away would take it away from that one and the two would take it from each other
 * endlessly, so it waits for the person to return to this page. An engine restart also closes it in an orderly way:
 * whoever uses it stops it when the changes stream drops and opens it again when it comes back. Returns the function that stops it.
 */
export function watchWindowCommands(client: EngineClient, app: string, handlers: WindowHandlers, options: WatchWindowOptions = {}): () => void {
  const heartbeatMs = (options.heartbeatSeconds ?? 15) * 1000
  const retry = options.retryMs ?? { min: 500, max: 10_000 }
  const scope = options.scope ?? (globalThis as unknown as Window)
  let stopped = false
  let controller: AbortController | null = null
  let attempt = 0
  let renewed = false
  let wake: (() => void) | null = null
  const offRenewal = client.onSessionChange(() => {
    renewed = true
    controller?.abort()
    wake?.()
  })

  /** Waits `ms` (or, without it, for the person to return to this page); a new session wakes it up. */
  const pause = (ms: number | null) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        scope.removeEventListener('focus', done)
        wake = null
        resolve()
      }
      const timer = ms === null ? undefined : setTimeout(done, ms)
      if (ms === null) scope.addEventListener('focus', done)
      wake = done
    })

  const answer = (window: string, command: string, result: WindowResult, view?: WindowView) => {
    if (stopped) return
    client.answerWindowCommand(app, command, { window, result, ...(view ? { view } : {}) }).catch((error) => {
      // The engine no longer expects it (it timed out): there is no one to answer.
      if (error instanceof EngineError && error.status === 404) return
      if (!stopped) handlers.onError?.(error)
    })
  }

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
      let window: string | null = null
      let closed = false
      try {
        arm()
        for await (const event of client.streamWindowCommands(app, { signal: current.signal, onOpen: arm })) {
          if (stopped) return
          arm()
          attempt = 0
          if (event.event === 'window') {
            window = (event.data as { window: string }).window
            handlers.onStatus?.('live')
            handlers.onProposals()
          } else if (event.event === 'proposals') handlers.onProposals()
          else if (event.event === 'show' && window) {
            const { command, target } = event.data as WindowShow
            const mine = window
            handlers.onShow(target).then(
              (result) => answer(mine, command, result),
              (error) => {
                handlers.onError?.(error)
                answer(mine, command, 'window_failed')
              },
            )
          } else if (event.event === 'see' && window) {
            const { command } = event.data as { command: string }
            try {
              answer(window, command, 'seen', handlers.onSee())
            } catch (error) {
              handlers.onError?.(error)
              answer(window, command, 'window_failed')
            }
          }
        }
        closed = window !== null
      } catch (error) {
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
      if (closed) {
        handlers.onStatus?.('replaced')
        await pause(null)
        continue
      }
      handlers.onStatus?.('down')
      const wait = Math.min(retry.max, retry.min * 2 ** attempt)
      attempt += 1
      await pause(wait)
    }
  }

  void run()

  return () => {
    stopped = true
    offRenewal()
    controller?.abort()
    wake?.()
  }
}
