import { useMemo } from 'react'
import { aiSteps, type RunAiStep } from '../../../sdk'
import { useEngine } from './EngineContext'

/**
 * This app's `runAiStep(step, input, context?)`, for the code of a custom view: it runs an AI step (atom
 * `app/ai-steps/<name>.json`) and returns its `output`; if it did not answer, it throws the engine's error with its rule.
 */
export function useAiStep(): RunAiStep {
  const { client, appId } = useEngine()
  return useMemo(() => aiSteps(client, appId), [client, appId])
}
