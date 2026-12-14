import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EngineError, pendingUndo, type AiCall, type UndoRequest } from '../../../sdk'
import { useChangeCounters, useEngine } from '../engine/EngineContext'
import { hasCapability, useEngineRead } from '../engine/useEngineRead'
import { settledOrLate, useSteadyRead } from '../engine/useSteadyRead'

const PAGE = 20
const MAX = 100

/** Does the engine offer the AI's calls and undoing them? */
export function useUndoOffered(): boolean {
  const { info, loading } = useEngine()
  return hasCapability(info, 'undo') && !loading
}

/**
 * What the AI asked to undo and is waiting for the person, by call. The engine announces each request made or decided.
 */
export function usePendingUndo(): Map<string, UndoRequest> {
  const { client, appId, atoms } = useEngine()
  const { writeVersion } = useChangeCounters()
  const offered = useUndoOffered()
  const read = useCallback(async () => pendingUndo(await client.listUndoRequests(appId)), [client, appId])
  const [version, setVersion] = useState(0)
  useEffect(() => setVersion((n) => n + 1), [atoms, writeVersion])
  return useEngineRead(offered ? read : null, version).value ?? NONE
}

const NONE: Map<string, UndoRequest> = new Map()

export interface AiCallsState {
  calls: AiCall[]
  loading: boolean
  error: EngineError | null
  hasMore: boolean
  loadMore: () => void
  refetch: () => void
}

const asError = (error: unknown): EngineError => (error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)))

/**
 * The AI's calls by pages, kept up to date on their own: after a write, what was already downloaded is re-read (up to
 * 100; what came before is downloaded again with "more"), because undoing a call changes the mark of an older one.
 * Reads are neither piled up nor dropped (`useSteadyRead`), and re-reading and downloading more go in turns: neither
 * overrides the other.
 */
export function useAiCalls(screen: string | undefined): AiCallsState {
  const { client, appId, info, atoms } = useEngine()
  const { writeVersion, resyncVersion } = useChangeCounters()
  const [state, setState] = useState<{ calls: AiCall[]; cursor: string | null; loading: boolean; error: EngineError | null }>({ calls: [], cursor: null, loading: true, error: null })
  const [again, setAgain] = useState(0)
  const now = useRef(state)
  /**
   * It changes every time the list is re-read or another one is started (`opened`): a previous cursor no longer follows
   * what is seen.
   */
  const list = useRef(0)
  const opened = useRef(0)
  const line = useRef<Promise<void>>(Promise.resolve())
  const put = useCallback((next: typeof state) => {
    now.current = next
    setState(next)
  }, [])
  const inTurn = useCallback((task: () => Promise<void>) => {
    const turn = line.current.then(task)
    line.current = settledOrLate(turn)
    return turn
  }, [])

  const read = useCallback(
    (alive: () => boolean) =>
      inTurn(async () => {
        if (!alive()) return
        try {
          const page = await client.listAiCalls(appId, { screen, limit: Math.min(MAX, Math.max(PAGE, now.current.calls.length)) })
          if (!alive()) return
          list.current += 1
          put({ calls: page.calls, cursor: page.next_cursor, loading: false, error: null })
        } catch (e) {
          if (alive()) put({ ...now.current, loading: false, error: asError(e) })
        }
      }),
    [client, appId, screen, inTurn, put],
  )

  useEffect(() => {
    put({ calls: [], cursor: null, loading: true, error: null })
    line.current = Promise.resolve()
    return () => {
      opened.current += 1
      list.current += 1
    }
  }, [read, put])

  // Each change of what is listed is a new version.
  const version = useMemo(() => ({}), [atoms, writeVersion, resyncVersion, again])
  useSteadyRead(read, version, info?.limits.min_refetch_ms ?? 250)

  const loadMore = () => {
    if (!state.cursor) return
    const asked = opened.current
    void inTurn(async () => {
      const { cursor } = now.current
      // The current cursor: if the list was re-read in the meantime, it continues from its own.
      if (!cursor || asked !== opened.current) return
      const mine = list.current
      try {
        const page = await client.listAiCalls(appId, { screen, limit: PAGE, cursor })
        if (mine !== list.current) return
        const known = new Set(now.current.calls.map((c) => c.call))
        put({ calls: [...now.current.calls, ...page.calls.filter((c) => !known.has(c.call))], cursor: page.next_cursor, loading: false, error: null })
      } catch (e) {
        if (mine === list.current) put({ ...now.current, error: asError(e) })
      }
    })
  }
  const refetch = useCallback(() => setAgain((n) => n + 1), [])

  return { calls: state.calls, loading: state.loading, error: state.error, hasMore: state.cursor !== null, loadMore, refetch }
}
