import type { EngineClient } from './client'
import { EngineError, willPass } from './errors'
import { QUERY_RETRY_MS, QUERY_TIMEOUT_RETRIES } from './timing'
import type { ChangeEvent, QueryParams, QueryResult, ReadQueryResult } from './types'

/** What a screen sees of a query it declared it reads. */
export interface QueryState {
  /** `true` until the first response arrived (with data or with an error). */
  loading: boolean
  /** It is being re-read (because of a change notice) and what is below is the latest that arrived. */
  refreshing: boolean
  /** The last good result; if a re-read fails, it is kept here next to the error. */
  result: QueryResult | null
  error: EngineError | null
}

export interface QueryStoreOptions {
  client: EngineClient
  app: string
  /**
   * The tables a query reads (`tables_read` of its atom, which the engine records when registering it). `null` if they
   * are not known: then the query is re-read on any table change, so as not to risk stale data.
   */
  tablesOf: (queryId: string) => string[] | null
  /** The limits announced by `GET /v1`; they are read on every read because they arrive after the app opens. */
  limits?: () => { minRefetchMs?: number; maxQueries?: number; queryTimeoutMs?: number }
  /** How long to wait for a read that does not answer before treating it as failed (if not given, `queryReadWait`). */
  readWaitMs?: number
}

/** What the engine may take beyond its queries in a read: waiting for a free connection (10 s) and a margin. */
const READ_WAIT_EXTRA_MS = 15_000
/** Allow each query its effective app deadline, as well as the initial wait for a connection. */
export function queryReadWait(queries: number, queryTimeoutMs = 5_000): number {
  return Math.max(1, queries) * queryTimeoutMs + READ_WAIT_EXTRA_MS
}

// A delay above the signed 32-bit timer range would otherwise fire immediately.
function scheduleDeadline(remaining: number, expire: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>
  function schedule(ms: number) {
    const step = Math.min(ms, 2_147_483_647)
    timer = setTimeout(ms > step ? () => schedule(ms - step) : expire, step)
  }
  schedule(remaining)
  return () => clearTimeout(timer)
}

interface Entry {
  key: string
  id: string
  params: QueryParams | undefined
  listeners: Set<() => void>
  state: QueryState
  /** It must be read (new, or a change notice reached it). */
  dirty: boolean
  /** If the reason is a change notice, the re-read respects the minimum interval. */
  byChange: boolean
  /** Transient failures in a row and the retry that is waiting. */
  failures: number
  retry?: ReturnType<typeof setTimeout>
}

const LOADING: QueryState = Object.freeze({ loading: true, refreshing: false, result: null, error: null })

/** The queries and their parameters, with keys in order, so that two ways of writing the same thing become one. */
export function queryKey(id: string, params?: QueryParams): string {
  const entries = Object.entries(params ?? {})
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `${id}\u0000${JSON.stringify(entries)}`
}

const asError = (error: unknown): EngineError => (error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)))

/**
 * The per-query reads of an app: each screen subscribes to what it reads, everything requested at the same time
 * travels in a single `read` call (a snapshot of the database), and when the engine reports which tables changed only
 * what those tables reach is re-read, with the minimum interval the engine announces. It knows nothing about React.
 */
export class QueryStore {
  private readonly entries = new Map<string, Entry>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private timerDue = 0
  private running = false
  private profileUpdate: Promise<void> | null = null

  /** An atom change can also change the timeout. Defer reads until the latest status arrives. */
  waitForProfile(update: Promise<void>): void {
    this.profileUpdate = update
    const finish = () => {
      if (this.profileUpdate !== update) return
      this.profileUpdate = null
      this.schedule()
    }
    void update.then(finish, finish)
  }
  private lastReadAt = 0

  constructor(private readonly options: QueryStoreOptions) {}

  /** Subscribes to a query; the first subscription requests it from the engine. Returns how to stop listening. */
  subscribe(id: string, params: QueryParams | undefined, listener: () => void): () => void {
    const key = queryKey(id, params)
    let entry = this.entries.get(key)
    if (!entry) {
      entry = { key, id, params: params && Object.keys(params).length > 0 ? { ...params } : undefined, listeners: new Set(), state: LOADING, dirty: true, byChange: false, failures: 0 }
      this.entries.set(key, entry)
      this.schedule()
    }
    entry.listeners.add(listener)
    return () => {
      const current = this.entries.get(key)
      if (!current) return
      current.listeners.delete(listener)
      // With no one reading it, it is no longer requested (React resubscribes at the same instant if it only remounted).
      if (current.listeners.size > 0) return
      clearTimeout(current.retry)
      this.entries.delete(key)
    }
  }

  /** The latest known about a query (the same object while it does not change, for `useSyncExternalStore`). */
  getState(id: string, params?: QueryParams): QueryState {
    return this.entries.get(queryKey(id, params))?.state ?? LOADING
  }

  /** Asks to read it again now (without waiting for a notice), e.g. after an error. */
  refetch(id: string, params?: QueryParams): void {
    const entry = this.entries.get(queryKey(id, params))
    if (!entry) return
    entry.dirty = true
    this.schedule()
  }

  /** The engine reported a change: what reads those tables is re-read, or everything if the atoms changed (the SQL may have changed). */
  notifyChange(event: Pick<ChangeEvent, 'tables' | 'atoms_changed'>): void {
    const changed = new Set(event.tables)
    let any = false
    for (const entry of this.entries.values()) {
      const tables = this.options.tablesOf(entry.id)
      const hit = event.atoms_changed || (changed.size > 0 && (tables === null || tables.some((t) => changed.has(t))))
      if (!hit) continue
      if (!entry.dirty) entry.byChange = true
      entry.dirty = true
      any = true
    }
    if (any) this.schedule()
  }

  /** The engine no longer has the earlier notices: everything is re-read. */
  notifyResync(): void {
    for (const entry of this.entries.values()) {
      if (!entry.dirty) entry.byChange = true
      entry.dirty = true
    }
    if (this.entries.size > 0) this.schedule()
  }

  /** Is there any query left with an error and not about to be read again? */
  get failed(): boolean {
    return [...this.entries.values()].some((entry) => entry.state.error && !entry.dirty)
  }

  private fail(entry: Entry, error: EngineError): void {
    clearTimeout(entry.retry)
    if (willPass(error) && (error.code !== 'query_timeout' || entry.failures < QUERY_TIMEOUT_RETRIES)) {
      entry.retry = setTimeout(
        () => {
          entry.dirty = true
          this.schedule()
        },
        Math.min(QUERY_RETRY_MS.max, QUERY_RETRY_MS.min * 2 ** entry.failures++),
      )
    }
    this.setState(entry, { loading: false, refreshing: false, error })
  }

  /** How many queries are being listened to (for tests and diagnostics). */
  get size(): number {
    return this.entries.size
  }

  // — reading —
  private schedule(): void {
    if (this.running || this.profileUpdate) return
    const dirty = [...this.entries.values()].filter((e) => e.dirty)
    if (dirty.length === 0) return
    const minRefetch = this.options.limits?.().minRefetchMs ?? 250
    // What is new is requested right away (what mounts together goes out together); what a notice asks for waits for the minimum interval.
    const wait = dirty.every((e) => e.byChange) ? Math.max(0, this.lastReadAt + minRefetch - Date.now()) : 0
    const due = Date.now() + wait
    // A read is already waiting: it stays, unless what just arrived cannot wait that long.
    if (this.timer && this.timerDue <= due) return
    if (this.timer) clearTimeout(this.timer)
    this.timerDue = due
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, wait)
  }

  private setState(entry: Entry, patch: Partial<QueryState>): void {
    entry.state = { ...entry.state, ...patch }
    for (const listener of [...entry.listeners]) listener()
  }

  private async flush(): Promise<void> {
    if (this.running || this.profileUpdate) return
    this.running = true
    try {
      const maxQueries = this.options.limits?.().maxQueries ?? 32
      let batch = [...this.entries.values()].filter((e) => e.dirty).slice(0, maxQueries)
      while (batch.length > 0) {
        for (const entry of batch) {
          entry.dirty = false
          entry.byChange = false
          if (entry.state.result || entry.state.error) this.setState(entry, { refreshing: true })
        }
        this.lastReadAt = Date.now()
        const failed = await this.readBatch(batch)
        // If a query failed alone (the engine states its position), the others are read again without it.
        batch = failed ? batch.filter((e) => e !== failed) : []
        if (failed) batch = batch.filter((e) => this.entries.get(e.key) === e)
      }
    } finally {
      this.running = false
      this.schedule()
    }
  }

  /** Reads a batch in a single call. Returns the query that failed alone, if the engine said which. */
  private async readBatch(batch: Entry[]): Promise<Entry | null> {
    const controller = new AbortController()
    let cancelDeadline: (() => void) | undefined
    // If it does not answer in time it is cut and counts as engine unreachable: the queries keep their last result with
    // the error and the next notice reads again.
    const late = new Promise<never>((_, reject) => {
      const wait = this.options.readWaitMs ?? queryReadWait(batch.length, this.options.limits?.().queryTimeoutMs)
      cancelDeadline = scheduleDeadline(wait, () => {
        controller.abort()
        reject(new EngineError(0, 'unreachable', 'La lectura de las consultas no contestó a tiempo.'))
      })
    })
    try {
      const snapshot = await Promise.race([
        this.options.client.readSnapshot(
          this.options.app,
          batch.map((e) => ({ id: e.id, params: e.params })),
          { signal: controller.signal },
        ),
        late,
      ])
      if (!snapshot) return null
      snapshot.results.forEach((result: ReadQueryResult, i) => {
        const entry = batch[i]
        if (!entry || this.entries.get(entry.key) !== entry) return
        const { id: _id, ...data } = result
        void _id
        clearTimeout(entry.retry)
        entry.failures = 0
        this.setState(entry, { loading: false, refreshing: false, result: data, error: null })
      })
      return null
    } catch (raw) {
      const error = asError(raw)
      const index = error.details.find((d) => typeof d.index === 'number')?.index
      const culprit = index !== undefined ? batch[index] : undefined
      if (culprit && batch.length > 1) {
        if (this.entries.get(culprit.key) === culprit) this.fail(culprit, error)
        return culprit
      }
      // Without knowing which one it was (or it is already the only one): all keep the error, with the last good result they had.
      for (const entry of batch) if (this.entries.get(entry.key) === entry) this.fail(entry, error)
      return null
    } finally {
      cancelDeadline?.()
    }
  }
}
