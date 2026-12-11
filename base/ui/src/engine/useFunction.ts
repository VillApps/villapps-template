import { useMemo } from 'react'
import { functions, type FunctionApi } from '../../../sdk'
import { useEngine } from './EngineContext'

/**
 * This app's actions with code (atoms `app/functions/<name>/`), for the code of a custom view:
 * `runAndWait(id, { input })` runs it and waits for its result (throws `FunctionRunError` if it fails or is interrupted),
 * `available()` says which ones the person using the view can run, and `run`, `get`, `cancel` and `list` are the individual operations.
 */
export function useFunction(): FunctionApi {
  const { client, appId } = useEngine()
  return useMemo(() => functions(client, appId), [client, appId])
}
