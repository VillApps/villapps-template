import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  EngineClient,
  EngineError,
  QueryStore,
  watchChanges,
  type AppInfo,
  type AppStatus,
  type AtomEntry,
  type BaseFieldType,
  isBaseFieldType,
  type CallerGrants,
  type ChangeStatus,
  grantsOf,
  pendingOf,
  type PendingChange,
  type EngineInfo,
  type FieldTypeDefinition,
  type MenuDefinition,
  type ScreenDefinition,
} from '../../../sdk'
import { willPass } from '../../../sdk/errors'
import { LOAD_RETRY_MS, LOAD_TIMEOUT_MS } from '../../../sdk/timing'

export interface EngineState {
  client: EngineClient
  /** The id of this session's app. */
  appId: string
  app: AppInfo | null
  info: EngineInfo | null
  atoms: AtomEntry[]
  status: AppStatus | null
  /** What was granted to the AI and, with it, to this page (read from the atoms): the page can do no more than that. */
  grants: CallerGrants
  /** The changes waiting on the person (removing a field or screen that has data); they leave on their own once confirmed, rejected, or when the field comes back. */
  pendingChanges: PendingChange[]
  /** `true` until the first complete read has arrived. */
  loading: boolean
  /** The engine did not answer or denied reading the app. */
  loadError: EngineError | null
  connection: ChangeStatus
  /** Goes up each time the engine reports that a table changed (or that everything must be re-read). */
  tableVersions: Record<string, number>
  resyncVersion: number
  /** Goes up with every change notice from the engine (any write), without saying which table: what the audit log reads. */
  writeVersion: number
  reload: () => Promise<void>
  /** Re-reads everything, as when the engine says it no longer has the earlier notices: the queries, the atoms and whatever follows `resyncVersion`. */
  resync: () => void
  /** The page runs inside another app (a phone, `embed.tsx`): no change stream, no engine screens, no file uploads and no printing. */
  embedded: boolean
  /** The query reads of this app: what `useQuery` and the app's own views read. */
  queries: QueryStore
}

/** The change counters: they go up with every engine notice. */
export type ChangeCounters = Pick<EngineState, 'tableVersions' | 'resyncVersion' | 'writeVersion'>

/** The part of the engine that does not change with every write: whoever reads it does not repaint on every change notice. */
export type EngineCore = Omit<EngineState, keyof ChangeCounters>

/**
  * The counters live outside the large context: if they were inside, every write to any table would repaint
  * everything that reads the engine (the frame, the brand, the layouts, each piece of a report). Whoever needs them
  * subscribes with `useChangeCounters` or `useChangeVersion`, and the latter repaints only if one of its tables changed.
 */
class ChangeCounterStore {
  private snapshot: ChangeCounters = { tableVersions: {}, resyncVersion: 0, writeVersion: 0 }
  private listeners = new Set<() => void>()
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  get = (): ChangeCounters => this.snapshot
  change(tables: string[]): void {
    let tableVersions = this.snapshot.tableVersions
    if (tables.length > 0) {
      tableVersions = { ...tableVersions }
      for (const table of tables) tableVersions[table] = (tableVersions[table] ?? 0) + 1
    }
    this.put({ ...this.snapshot, tableVersions, writeVersion: this.snapshot.writeVersion + 1 })
  }
  resync(): void {
    this.put({ ...this.snapshot, resyncVersion: this.snapshot.resyncVersion + 1 })
  }
  private pending = false
  private put(next: ChangeCounters): void {
    this.snapshot = next
    // A burst of notices repaints once: repainting on each one breaks React ("Maximum update depth exceeded").
    if (this.pending) return
    this.pending = true
    setTimeout(() => {
      this.pending = false
      for (const listener of [...this.listeners]) listener()
    }, 0)
  }
}

const EngineContext = createContext<EngineCore | null>(null)
const CountersContext = createContext<ChangeCounterStore | null>(null)

/** The engine without the change counters (used by the base: it does not repaint on every write). */
export function useEngine(): EngineCore {
  const value = useContext(EngineContext)
  if (!value) throw new Error('useEngine se usa dentro de <EngineProvider>.')
  return value
}

/** How the change stream is, or `null` outside the engine. */
export const useConnection = (): ChangeStatus | null => useContext(EngineContext)?.connection ?? null

function useCounterStore(): ChangeCounterStore {
  const store = useContext(CountersContext)
  if (!store) throw new Error('useEngine se usa dentro de <EngineProvider>.')
  return store
}

/** The change counters; whoever reads them repaints on every engine notice. */
export function useChangeCounters(): ChangeCounters {
  const store = useCounterStore()
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

/** Everything together, as an app sees it (`useEngine` of `@villapps/base`): it repaints on every change notice. */
export function useEngineState(): EngineState {
  const core = useEngine()
  const counters = useChangeCounters()
  return useMemo(() => ({ ...core, ...counters }), [core, counters])
}

interface ProviderProps {
  client: EngineClient
  appId: string
  /** How it learns of changes: through the engine stream (`stream`) or only when `resync` is called (`manual`, the page inside another app). */
  changes?: 'stream' | 'manual'
  children: ReactNode
}

export function EngineProvider(props: ProviderProps) {
  const { client, appId, changes = 'stream' } = props
  const [app, setApp] = useState<AppInfo | null>(null)
  const [info, setInfo] = useState<EngineInfo | null>(null)
  const [atoms, setAtoms] = useState<AtomEntry[]>([])
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<EngineError | null>(null)
  const [connection, setConnection] = useState<ChangeStatus>('connecting')
  const counters = useMemo(() => new ChangeCounterStore(), [])
  const alive = useRef(true)
  const reading = useRef(0)
  const engineRead = useRef(false)
  /** The app was read at least once: there is something good on screen. */
  const loaded = useRef(false)
  /** The last read of the app failed; how many in a row did, how many of them were cut, and the next attempt. */
  const failed = useRef(false)
  const failures = useRef(0)
  const cuts = useRef(0)
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** What waits for the first read to end, well or badly: opening the stream. */
  const settled = useRef<() => void>(undefined)
  // The query store reads the latest atoms and limits without being rebuilt every time they change.
  const latest = useRef<{ atoms: AtomEntry[]; info: EngineInfo | null; status: AppStatus | null }>({ atoms: [], info: null, status: null })
  const queries = useMemo(
    () =>
      new QueryStore({
        client,
        app: appId,
        tablesOf: (id) => {
          const entry = latest.current.atoms.find((a) => a.kind === 'query' && (a.id === id || (a.definition as { aliases?: string[] } | null)?.aliases?.includes(id)))
          return entry?.query?.tables_read ?? null
        },
        limits: () => ({
          minRefetchMs: latest.current.info?.limits.min_refetch_ms,
          maxQueries: latest.current.status?.read_max_queries ?? latest.current.info?.limits.read_max_queries,
          queryTimeoutMs: latest.current.status?.query_timeout_ms ?? latest.current.info?.limits.query_timeout_ms,
        }),
      }),
    [client, appId],
  )

  // What the engine offers is read once; if that read failed, every re-read tries it again: without it the page
  // would be left without a home page, brand or mode until reloaded.
  const readEngine = useCallback(async (signal?: AbortSignal) => {
    const engine = await client.getEngine(signal)
    if (!alive.current) return null
    engineRead.current = true
    latest.current.info = engine
    setInfo(engine)
    return engine
  }, [client])

  /**
   * Reads the app, with a deadline. What passes by itself is asked again, further and further apart; meanwhile an app that is
   * already on screen stays as it was, without an error: the stream says whether there is a connection.
   */
  const readApp = useCallback(async (): Promise<void> => {
    const ticket = ++reading.current
    clearTimeout(retry.current)
    failed.current = false
    const deadline = new AbortController()
    const { signal } = deadline
    const timer = setTimeout(() => deadline.abort(), Math.min(LOAD_TIMEOUT_MS.max, LOAD_TIMEOUT_MS.min * 2 ** cuts.current))
    try {
      if (!engineRead.current) await readEngine(signal).catch(() => null)
      const [nextAtoms, nextStatus, apps] = await Promise.all([client.listAtoms(appId, undefined, signal), client.getStatus(appId, signal), client.listApps(signal)])
      if (!alive.current || ticket !== reading.current) return
      latest.current.atoms = nextAtoms
      latest.current.status = nextStatus
      setAtoms(nextAtoms)
      setStatus(nextStatus)
      setApp(apps.find((a) => a.id === appId) ?? apps[0] ?? null)
      setLoadError(null)
      setLoading(false)
      loaded.current = true
      failures.current = 0
      cuts.current = 0
      settled.current?.()
    } catch (error) {
      if (!alive.current || ticket !== reading.current) return
      const failure = error instanceof EngineError ? error : new EngineError(0, 'unreachable', signal.aborted ? 'El motor no contestó a tiempo.' : String(error))
      const streamed = changes === 'stream'
      const again = streamed && willPass(failure)
      failed.current = true
      if (signal.aborted) cuts.current += 1
      if (again) retry.current = setTimeout(() => void readApp(), Math.min(LOAD_RETRY_MS.max, LOAD_RETRY_MS.min * 2 ** failures.current++))
      // A withdrawn session (401) is read again when the stream opens with the new one.
      if (!loaded.current || !(again || (streamed && failure.status === 401))) setLoadError(failure)
      if (again) return
      setLoading(false)
      settled.current?.()
    } finally {
      clearTimeout(timer)
    }
  }, [client, appId, changes, readEngine])

  const resync = useCallback(() => {
    queries.waitForProfile(readApp())
    queries.notifyResync()
    counters.resync()
  }, [queries, readApp, counters])

  useEffect(() => {
    alive.current = true
    engineRead.current = false
    loaded.current = false
    failures.current = 0
    cuts.current = 0
    let stop: (() => void) | undefined
    let wasDown = false
    // The only way back from a cut is the stream opening again: only then is everything re-read, because by then there is
    // someone to answer.
    settled.current = () => {
      settled.current = undefined
      if (changes === 'manual') {
        setConnection('live')
        return
      }
      stop = watchChanges(
        client,
        appId,
        {
          onChange: (event) => {
            if (event.atoms_changed) queries.waitForProfile(readApp())
            queries.notifyChange(event)
            counters.change(event.tables)
          },
          // Also when the stream opens without a `Last-Event-ID` proving continuity (the first time and after a drop with no
          // notices seen): something may have changed between the read and the stream, so everything is re-read, once. What the
          // person is typing in an open form is left alone: it is only rebuilt if its permissions or the record change.
          onResync: () => {
            wasDown = false
            resync()
          },
          onStatus: (next) => {
            if (!alive.current) return
            if (next === 'down') wasDown = true
            // With continuity proven no change was lost, but what was asked for during the cut failed.
            if (next === 'live' && (wasDown || failed.current || queries.failed)) {
              wasDown = false
              resync()
            }
            setConnection(next)
          },
        },
        { heartbeatSeconds: latest.current.info?.limits.heartbeat_s ?? 15 },
      )
    }
    void readApp()
    return () => {
      alive.current = false
      settled.current = undefined
      clearTimeout(retry.current)
      stop?.()
    }
  }, [client, appId, changes, readApp, queries, resync, counters])

  const grants = useMemo(() => grantsOf(atoms), [atoms])
  const pendingChanges = useMemo(() => pendingOf(status), [status])
  const value = useMemo<EngineCore>(
    () => ({ client, appId, app, info, atoms, status, grants, pendingChanges, loading, loadError, connection, reload: readApp, resync, embedded: changes === 'manual', queries }),
    [client, appId, app, info, atoms, status, grants, pendingChanges, loading, loadError, connection, readApp, resync, changes, queries],
  )
  return (
    <CountersContext.Provider value={counters}>
      <EngineContext.Provider value={value}>{props.children}</EngineContext.Provider>
    </CountersContext.Provider>
  )
}

/** A number that changes when the engine reports that any of those tables changed (or that everything must be re-read). */
export function useChangeVersion(...tables: Array<string | undefined>): string {
  const store = useCounterStore()
  // It is a text: a notice from another table gives the same text and whoever reads it does not repaint.
  const read = () => {
    const { tableVersions, resyncVersion } = store.get()
    return `${resyncVersion}:` + tables.map((t) => (t ? (tableVersions[t] ?? 0) : 0)).join(',')
  }
  return useSyncExternalStore(store.subscribe, read, read)
}

export interface AtomIndex {
  screens: Map<string, AtomEntry>
  fieldTypes: Map<string, AtomEntry>
  menus: Map<string, AtomEntry>
  /** AI steps, by id: the activity feed shows the step's title. */
  aiSteps: Map<string, AtomEntry>
  appAtom: AtomEntry | null
}

/** The atoms by kind and by id; a screen can also be found by its aliases. */
export function indexAtoms(atoms: AtomEntry[]): AtomIndex {
  const screens = new Map<string, AtomEntry>()
  const fieldTypes = new Map<string, AtomEntry>()
  const menus = new Map<string, AtomEntry>()
  const aiSteps = new Map<string, AtomEntry>()
  let appAtom: AtomEntry | null = null
  for (const atom of atoms) {
    if (atom.kind === 'screen') {
      screens.set(atom.id, atom)
    } else if (atom.kind === 'field-type') fieldTypes.set(atom.id, atom)
    else if (atom.kind === 'menu') menus.set(atom.id, atom)
    else if (atom.kind === 'ai-step') aiSteps.set(atom.id, atom)
    else if (atom.kind === 'app') appAtom = atom
  }
  for (const atom of atoms) {
    if (atom.kind !== 'screen') continue
    for (const alias of (atom.definition as { aliases?: string[] } | null)?.aliases ?? []) if (!screens.has(alias)) screens.set(alias, atom)
  }
  return { screens, fieldTypes, menus, aiSteps, appAtom }
}

export function useAtomIndex(): AtomIndex {
  const { atoms } = useEngine()
  return useMemo(() => indexAtoms(atoms), [atoms])
}

export const screenOf = (entry: AtomEntry | undefined): ScreenDefinition | null =>
  entry?.definition && entry.kind === 'screen' ? (entry.definition as unknown as ScreenDefinition) : null
export const menuOf = (entry: AtomEntry | undefined): MenuDefinition | null =>
  entry?.definition && entry.kind === 'menu' ? (entry.definition as unknown as MenuDefinition) : null
export const fieldTypeOf = (entry: AtomEntry | undefined): FieldTypeDefinition | null =>
  entry?.definition && entry.kind === 'field-type' ? (entry.definition as unknown as FieldTypeDefinition) : null

/** A field's base type: itself if it is one of the twenty-two, or the one its `field-type` is built on. */
export function useBaseOf(): (field: { type: string }) => BaseFieldType {
  const index = useAtomIndex()
  return useCallback(
    (field) => {
      if (isBaseFieldType(field.type)) return field.type
      return fieldTypeOf(index.fieldTypes.get(field.type))?.base ?? 'text'
    },
    [index],
  )
}
