import { useCallback, useEffect, useState } from 'react'
import { EngineError } from '../../../sdk'
import { useEngine } from './EngineContext'
import { useSteadyRead } from './useSteadyRead'

export interface EngineRead<T> {
  /** The latest value read; `null` until the first read or if the engine does not offer it to the caller. */
  value: T | null
  error: EngineError | null
  reload: () => void
}

/**
 * Reads something from the engine and reads it again, without piling up reads (`useSteadyRead`), when `version` changes. With `read` set to `null` it does not read. A `403` or `404` means
 * the engine does not offer it to the caller (e.g. over the network): there is no value and it is not an error to show.
 */
export function useEngineRead<T>(read: (() => Promise<T>) | null, version: unknown): EngineRead<T> {
  const [state, setState] = useState<{ value: T | null; error: EngineError | null }>({ value: null, error: null })
  const [again, setAgain] = useState(0)
  const { info } = useEngine()
  useEffect(() => {
    if (!read) setState((previous) => (previous.value === null && previous.error === null ? previous : { value: null, error: null }))
  }, [read])
  const once = useCallback(
    (alive: () => boolean) =>
      read!().then(
        (value) => {
          if (alive()) setState({ value, error: null })
        },
        (e) => {
          if (!alive()) return
          const error = e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e))
          if (error.status === 403 || error.status === 404) setState({ value: null, error: null })
          else setState((previous) => ({ ...previous, error }))
        },
      ),
    [read],
  )
  useSteadyRead(read ? once : null, `${String(version)}:${again}`, info?.limits.min_refetch_ms ?? 250)
  const reload = useCallback(() => setAgain((n) => n + 1), [])
  return { ...state, reload }
}

/** Does the engine offer this capability? (`GET /v1` `capabilities`.) */
export function hasCapability(info: { capabilities: string[] } | null, name: string): boolean {
  return info?.capabilities.includes(name) === true
}
