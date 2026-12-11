import { EngineError } from './errors'
import type { components } from './schema'

type S = components['schemas']

/**
 * How a record of a screen is kept with `keeping` (contract `keeping.yaml`): it comes along with the record
 * (`RecordEnvelope.keeping`), and only if it is frozen. `frozen_at` is when it was frozen and `retain_until`, until when it is
 * retained (`null`: no end date).
 */
export type RecordKeeping = S['RecordKeeping']

/**
 * The rules with which the engine rejects something because of how records are kept. The list is open: the engine can
 * add others within v1.
 */
export const KEEPING_RULES = [
  'record_frozen',
  'record_retired',
  'record_kept_reference',
  'read_log_unavailable',
] as const
export type KeepingRule = (typeof KEEPING_RULES)[number]

/** The keeping rule with which the engine rejected (`record_frozen`…), or `null` if the error is about something else. */
export function keepingRule(error: unknown): KeepingRule | null {
  if (!(error instanceof EngineError)) return null
  const found = error.details.find((d) => (KEEPING_RULES as readonly string[]).includes(d.rule))
  return found ? (found.rule as KeepingRule) : null
}
