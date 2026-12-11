import type { AuditEntry } from '../../../sdk'
import type { Translate } from '../i18n/I18n'

/** The rules with which the engine says why an AI step did not respond (contract `ai-steps.yaml`). */
const CAUSES = [
  'ai_client_not_chosen',
  'ai_client_not_installed',
  'ai_client_not_signed_in',
  'ai_client_failed',
  'ai_client_no_files',
  'ai_step_timeout',
  'ai_step_answer_invalid',
  'ai_step_daily_limit',
  'ai_step_busy',
  // the engine closed it on startup: it stopped midway through a run (never an API response)
  'ai_step_interrupted',
]

/** A run of an AI step (`ai_step`) in words. */
export interface StepRun {
  step: string
  status: 'answered' | 'failed' | 'denied' | string
  /** The result line: answered, failed with its cause, or denied. */
  outcome: string
  /** Process, record, AI and version, which criterion applied, attempts and duration (only what came). */
  details: string[]
  /** What it received and what it answered, as readable JSON (null if there is none). */
  input: string | null
  output: string | null
  /** The AI's last response that did not match what was asked (never a valid output). */
  rejected: string | null
  /** Whether the run reached the AI: with attempts or with duration. One denied or cut off before calling it, no. */
  reached: boolean
}

type After = NonNullable<AuditEntry['after']>

const str = (after: After, key: string): string | null => {
  const v = after[key]
  if (v === null || v === undefined) return null
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return null
}

/** JSON saved as text, indented to be readable; the text as is if it is not JSON. */
const pretty = (text: string | null): string | null => {
  if (text === null) return null
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** The `ai_step` entry of the log in words; null if it is not one. */
export function stepRun(entry: AuditEntry, t: Translate): StepRun | null {
  if (entry.action !== 'ai_step' || !entry.after) return null
  const after = entry.after
  const status = str(after, '@status') ?? ''
  const rule = str(after, '@rule')
  let outcome: string
  if (status === 'answered') outcome = t('activity.step.answered')
  else if (status === 'denied') outcome = t('activity.step.denied')
  else {
    const cause = rule && CAUSES.includes(rule) ? t(`activity.step.cause.${rule}`) : t('activity.step.cause.other', { rule: rule ?? '—' })
    outcome = t('activity.step.failed', { cause })
  }
  // It is derived from the data: a run that reached the AI has attempts or duration; otherwise a rule fired before reaching it.
  const reached = status === 'answered' || Number(str(after, '@attempts') ?? 0) > 0 || Number(str(after, '@duration_ms') ?? 0) > 0
  const details: string[] = []
  if (!reached) details.push(t('activity.step.not_reached'))
  const process = str(after, '@process')
  const record = str(after, '@record')
  const client = str(after, '@client')
  const version = str(after, '@client_version')
  const attempts = str(after, '@attempts')
  const ms = str(after, '@duration_ms')
  if (process) details.push(t('activity.step.process', { process }))
  if (record) details.push(t('activity.step.record', { record }))
  if (client && reached) details.push(version ? t('activity.step.client', { name: client, version }) : t('activity.step.client_unversioned', { name: client }))
  const criterion = str(after, '@criterion')
  if (criterion === 'owner' || criterion === 'default') details.push(t(`activity.step.criterion.${criterion}`))
  if (attempts && attempts !== '0') details.push(t('activity.step.attempts', { count: attempts }))
  // A run that did not reach the AI took no time worth mentioning.
  if (ms && Number(ms) > 0) details.push(t('activity.step.duration', { seconds: (Number(ms) / 1000).toFixed(1) }))
  return { step: str(after, '@step') ?? '', status, outcome, details, input: pretty(str(after, '@input')), output: pretty(str(after, '@output')), rejected: pretty(str(after, '@answer_rejected')), reached }
}
