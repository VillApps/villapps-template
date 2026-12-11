import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { queryKey, type EngineError, type QueryParams, type QueryResult } from '../../../sdk'
import { useEngine } from './EngineContext'

export interface UseQueryResult {
  /** Until the first response arrives (with data or with an error). */
  loading: boolean
  /** It is being re-read because of a change notice; `data` and `records` are the latest that arrived. */
  refreshing: boolean
  /** The result exactly as the engine sends it: typed columns and rows in the same order (or `null` yet). */
  data: QueryResult | null
  /** The rows as objects keyed by column name, to render them without counting positions. */
  records: Array<Record<string, unknown>>
  /** The engine's error (permission, SQL, time, parameter); `data` keeps the last good data if there was any. */
  error: EngineError | null
  /** Reads again now, without waiting for a notice (e.g. after an error). */
  refetch: () => void
}

/**
 * Reads a query of the app (`query` atom) and keeps it up to date: the engine reports which tables changed and only
 * what those tables reach is re-read, without reloading the page or re-rendering what did not change. All the queries
 * that a screen requests at once travel in a single read. `id` is the atom's id (`app.pending_by_status`) and
 * `params` the parameters by name; two calls with the same values share the read.
 */
export function useQuery(id: string, params?: QueryParams): UseQueryResult {
  const { queries } = useEngine()
  const key = queryKey(id, params)
  // `params` is usually a new object on every render; the key says whether it really changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => params, [key])
  const subscribe = useCallback((listener: () => void) => queries.subscribe(id, stable, listener), [queries, id, stable])
  const getSnapshot = useCallback(() => queries.getState(id, stable), [queries, id, stable])
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  // A `refetch` that stays the same as long as the query does not change, so it can be put in dependency lists.
  const refetch = useCallback(() => queries.refetch(id, stable), [queries, id, stable])
  const result = state.result
  const records = useMemo(() => {
    if (!result) return []
    const names = result.columns.map((c) => c.name)
    return (result.rows ?? []).map((row) => Object.fromEntries(names.map((name, i) => [name, (row as unknown[])[i]])))
  }, [result])
  return { loading: state.loading, refreshing: state.refreshing, data: result, records, error: state.error, refetch }
}
