import type { components } from './schema'

type S = components['schemas']

// Undoing what the AI wrote (undo.yaml). The page lists the calls and what the AI asked to undo; planning and
// undoing belong to the person, on the engine's `undo` screen (`openPanel`): there is nothing here to confirm with.

/** An AI call: a whole write transaction, with its entries and whether it was undone. */
export type AiCall = S['AiCall']
export type AiCallEntry = S['AiCallEntry']
export type AiCallPage = S['AiCallPage']
/** The nine reasons not to undo. */
export type UndoReason = S['UndoReason']
/** A request from the AI to undo a call; `pending` while the person has not decided. */
export type UndoRequest = S['UndoRequest']

export interface ListAiCallsParams {
  /** Only the calls that wrote on this screen. */
  screen?: string
  /** Only those that wrote this record (with `screen`). */
  record?: number
  /** From 1 to 100; 20 without it. */
  limit?: number
  cursor?: string
}

/** The requests awaiting the person, keyed by the call they undo. */
export function pendingUndo(requests: UndoRequest[]): Map<string, UndoRequest> {
  return new Map(requests.filter((r) => r.state === 'pending').map((r) => [r.call, r]))
}
