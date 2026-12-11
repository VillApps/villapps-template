import type { EngineClient } from './client'
import { EngineError } from './errors'
import type { components } from './schema'

type S = components['schemas']

/** The run of an AI step that answered (`runAiStep` of the contract), with the shape of its `output`. */
export type AiStepRun<O = Record<string, unknown>> = Omit<S['AiStepRun'], 'output'> & { output: O }
/** For the log: the process and the record in which the step runs. It is never sent to the AI. */
export type AiStepContext = NonNullable<S['AiStepRunRequest']['context']>
/** The input of a step, by parameter name (`input` of the atom); a record goes by its id. */
export type AiStepInput = Record<string, string | number | boolean | null>

/**
 * The rules with which a step that did not answer ends (contract `ai-steps.yaml`). The list is open: the engine can
 * add others within v1.
 */
export const AI_STEP_RULES = [
  'denied',
  'ai_client_not_chosen',
  'ai_client_not_installed',
  'ai_client_not_signed_in',
  'ai_client_failed',
  'ai_client_no_files',
  'ai_step_daily_limit',
  'ai_step_busy',
  'ai_step_answer_invalid',
  'ai_step_timeout',
] as const
export type AiStepRule = (typeof AI_STEP_RULES)[number]

/** Runs an AI step of the app and returns what it answered, with the shape of its `output`. */
export type RunAiStep = <O = Record<string, unknown>>(step: string, input?: AiStepInput, context?: AiStepContext) => Promise<O>

/**
 * `runAiStep` bound to an app: runs the step with the page's permissions (those of the AI) and returns its `output`. If
 * the step did not answer it throws the engine's `EngineError`, with the rule in `details` (`aiStepRule(error)`): the code
 * that follows decides what to do, and must never invent a value in place of the one that did not arrive.
 */
export function aiSteps(client: EngineClient, app: string): RunAiStep {
  return async <O,>(step: string, input?: AiStepInput, context?: AiStepContext): Promise<O> => {
    const run = await client.runAiStep<O>(app, step, input, context)
    return run.output
  }
}

/** The rule with which an AI step that did not answer ended, or `null` if the error is not about that (or is another error). */
export function aiStepRule(error: unknown): AiStepRule | (string & {}) | null {
  if (!(error instanceof EngineError)) return null
  return error.details.find((d) => typeof d.rule === 'string')?.rule ?? null
}
