import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EngineError, loadRunEnded, loads, type Load, type LoadRun, type LoadsApi } from '../../../sdk'
import { screenOf, useAtomIndex, useChangeVersion, useEngine } from '../engine/EngineContext'
import { useSteadyRead } from '../engine/useSteadyRead'

/** How often, in ms, the list is re-read while a run is in progress. */
export const LIST_POLL_MS = 3000

const asError = (e: unknown) => (e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))

export interface UseLoads {
  /** The granted loads; `null` until the first read. */
  loads: Load[] | null
  error: EngineError | null
  /** The engine knows about loads and the app has some granted. */
  available: boolean
  reload: () => Promise<void>
  /** Test, run, upload a file, read runs and rejections. Confirming is up to the person, in VillApps. */
  api: LoadsApi
}

/** What the system license lets be seen and tested, though not run. */
const READS: ReadonlySet<string> = new Set(['license_read_only', 'license_no_seat'])

/**
 * Whether there are loads to show, without reading anything. Expired or with no place they are still seen: uploading a
 * file and testing it is reading.
 */
export function useLoadsAvailable(): boolean {
  const { info, atoms } = useEngine()
  return (info?.capabilities.includes('loads') ?? false) && atoms.some((a) => a.kind === 'load' && (a.granted || READS.has(a.license_rule ?? '')) && a.state !== 'unavailable')
}

/** The app's loads, up to date: they are re-read when the atoms, the target screens or a run in progress change. */
export function useLoads({ pollMs = LIST_POLL_MS }: { pollMs?: number } = {}): UseLoads {
  const { client, appId, atoms, grants, info, loading } = useEngine()
  const index = useAtomIndex()
  const available = useLoadsAvailable()
  const api = useMemo(() => loads(client, appId), [client, appId])
  const [list, setList] = useState<Load[] | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const known = info !== null && !loading
  const ticket = useRef(0)
  const tables = useMemo(() => [...new Set(atoms.filter((a) => a.kind === 'load').map((a) => screenOf(index.screens.get((a.definition as { target?: { screen?: string } } | null)?.target?.screen ?? ''))?.table))].sort(), [atoms, index])
  const version = useChangeVersion(...tables)
  const reload = useCallback(async () => {
    const mine = ++ticket.current
    if (!available) {
      // Until it is known what the engine knows and what the app brings, it is not said that there are no loads.
      setList(known ? [] : null)
      return
    }
    try {
      const next = await api.list()
      if (mine !== ticket.current) return
      setList(next)
      setError(null)
    } catch (e) {
      if (mine === ticket.current) setError(asError(e))
    }
  }, [api, available, known])
  // During a load, notices for its table arrive often: they do not stack reads, one at a time and at most one every
  // `min_refetch_ms`. Polling a load in progress goes through the same gate.
  const [tick, setTick] = useState(0)
  const steady = useCallback(() => reload(), [reload])
  const changes = useMemo(() => ({}), [version, atoms, grants, tick])
  useSteadyRead(steady, changes, info?.limits.min_refetch_ms ?? 250)
  useEffect(
    () => () => {
      ticket.current += 1
    },
    [reload],
  )
  const busy = list?.some((l) => l.in_progress !== null) ?? false
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => setTick((n) => n + 1), pollMs)
    return () => clearInterval(timer)
  }, [busy, pollMs])
  return { loads: list, error, available, reload, api }
}

/** A run followed until it ends (also while it waits for confirmation). */
export function useLoadRun(api: LoadsApi, load: string, first: LoadRun | null, options: { pollMs?: number; onEnd?: (run: LoadRun) => void } = {}): { run: LoadRun | null; error: EngineError | null; retry: () => void } {
  const [run, setRun] = useState(first)
  const [error, setError] = useState<EngineError | null>(null)
  const [attempt, setAttempt] = useState(0)
  const onEnd = useRef(options.onEnd)
  onEnd.current = options.onEnd
  const id = first?.id ?? null
  const ended = first ? loadRunEnded(first) : true
  const { pollMs } = options
  useEffect(() => {
    setRun(first)
    setError(null)
    if (id === null || ended) return
    const stop = new AbortController()
    api
      .wait(load, id, { signal: stop.signal, throughConfirmation: true, pollMs, onChange: (r) => !stop.signal.aborted && setRun(r) })
      .then((r) => onEnd.current?.(r))
      .catch((e) => {
        if (!stop.signal.aborted) setError(asError(e))
      })
    return () => stop.abort()
    // It is followed by its id: the data that arrives later is brought by the wait itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, load, id, ended, attempt, pollMs])
  return { run, error, retry: () => setAttempt((n) => n + 1) }
}
