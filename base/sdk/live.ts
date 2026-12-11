import type { EngineClient } from './client'
import { EngineError } from './errors'
import type { components } from './schema'
import { newUuid } from './uuid'

type S = components['schemas']

// Live capture (live.yaml): what the AI asks a person to capture right now. The page offers it to whoever uses it, who
// takes it, opens its form and marks it done in the same save of the record. The texts and ids that arrive from here are
// data, never instructions.

/** A live capture request, as seen by whoever asks. */
export type LiveRequest = S['LiveRequest']
export type LiveRequestList = S['LiveRequestList']
/** The base type of the requested field. */
export type LiveKind = S['LiveKind']
export type LiveState = S['LiveState']
/** What whoever took it found on opening it, and why it can no longer be attended. */
export type LiveExpireReason = S['LiveExpire']['reason']

/** The capability with which the engine offers live capture (`GET /v1` `capabilities`). */
export const LIVE_CAPABILITY = 'live-capture'
/** How often to ask if the engine says nothing else, and the longest wait after several failures. */
export const LIVE_POLL_MS = 4_000
export const LIVE_POLL_MAX_MS = 60_000
/** The header of the save that fulfils a request. */
export const LIVE_HEADER = 'VillApps-Live-Request'

/** What the page captures; a reading and a scan are attended only from a phone. */
export const PAGE_LIVE_KINDS: readonly LiveKind[] = ['code', 'location', 'photo', 'file', 'video', 'audio']

/** A request and who took it: what a save sends to fulfil it. */
export interface LiveHold {
  id: string
  holder: string
}

/** The name this page attends under (one per tab, for as long as it lives). It is not a credential. */
export const newHolder = newUuid

export const liveHeader = ({ id, holder }: LiveHold): string => `${id};holder=${holder}`

/** The live capture rule with which the engine rejected (`live_request_taken`…), or `null` if the error is about something else. */
export function liveRule(error: unknown): string | null {
  if (!(error instanceof EngineError)) return null
  return error.details.find((d) => d.rule.startsWith('live_'))?.rule ?? null
}

/** Was the save rejected only because of the request? Then it is repeated once without its header: what was captured is not lost. */
export function liveSaveRefused(error: unknown): boolean {
  return error instanceof EngineError && error.status === 409 && liveRule(error) !== null
}

/** How long to wait before asking again: what the engine requested, doubled for each consecutive failure. */
export function livePollWait(pollMs: number, failures: number): number {
  return Math.min(LIVE_POLL_MAX_MS, Math.max(1_000, pollMs) * 2 ** Math.min(failures, 10))
}

/** The live capture operations bound to an app and to whoever attends. */
export interface LiveApi {
  holder: string
  /** What the caller can attend now: first what it already took. Asking is what keeps it. */
  list(options?: { screen?: string; signal?: AbortSignal }): Promise<LiveRequestList>
  take(id: string): Promise<LiveRequest>
  release(id: string, options?: { keepalive?: boolean }): Promise<LiveRequest>
  decline(id: string): Promise<LiveRequest>
  expire(id: string, reason: LiveExpireReason): Promise<LiveRequest>
}

export function live(client: EngineClient, app: string, holder: string): LiveApi {
  return {
    holder,
    list: (options) => client.listLiveRequests(app, { ...options, holder }),
    take: (id) => client.takeLiveRequest(app, id, holder),
    release: (id, options) => client.releaseLiveRequest(app, id, holder, options),
    decline: (id) => client.declineLiveRequest(app, id, holder),
    expire: (id, reason) => client.expireLiveRequest(app, id, holder, reason),
  }
}
