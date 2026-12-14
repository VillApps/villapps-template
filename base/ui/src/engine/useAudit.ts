import { useCallback, useEffect, useRef, useState } from 'react'
import { EngineError, type AuditEntry, type AuditPage } from '../../../sdk'
import { useChangeCounters, useEngine } from './EngineContext'

export interface UseAuditOptions {
  /** Only what was written by a group (`owner`, `ai`, `admins` or a created one); without it, everything. */
  group?: string
  /** Only what was done by this person (their account). */
  person?: string
  /** Only what was done by this AI client (its name). */
  client?: string
  /** Only what was written on this screen (its atom id). */
  screen?: string
  /** How many entries each page brings (25 by default). */
  limit?: number
}

export interface UseAuditResult {
  /**
   * The entries read so far, most recent first, as the engine returns them. With the view open while writes keep coming,
   * the oldest ones are dropped from about 200 on (`AUDIT_KEEP`, or as far as the person got with "more"); "more"
   * brings them back.
   */
  entries: AuditEntry[]
  /** Until the first page arrives (with data or with an error). */
  loading: boolean
  /** The next page is being read. */
  loadingMore: boolean
  /** The engine's last error; `entries` keeps the last good data. It clears with the next good read. */
  error: EngineError | null
  /** There are more older entries to read. */
  hasMore: boolean
  /** Reads the next page and puts it at the end. */
  loadMore: () => void
  /** Reads again from the beginning now, without waiting for a notice (e.g. after an error). */
  refetch: () => void
}

interface State {
  entries: AuditEntry[]
  cursor: string | null
  loading: boolean
  loadingMore: boolean
  error: EngineError | null
  /** How far the person has read (the first page and those requested with «more»). */
  reach: number
  /** The cursor the engine gave after the last entry of each page read: the only place where the list can be cut. */
  marks: Map<number, string>
}

const INITIAL: State = { entries: [], cursor: null, loading: true, loadingMore: false, error: null, reach: 0, marks: new Map() }

/** The marks of a new page: its last entry with the cursor that follows it. */
function marksOf(page: AuditPage, previous?: Map<number, string>): Map<number, string> {
  const marks = new Map(previous)
  const last = page.entries[page.entries.length - 1]
  if (last && page.next_cursor !== null) marks.set(last.id, page.next_cursor)
  return marks
}

/**
  * How many entries are kept at most because of what the writes bring (or up to where the person reached, if more):
  * with the view open for hours, every write added entries at the top and nothing was released.
 */
export const AUDIT_KEEP = 200

type Mode = 'merge' | 'replace'

const asError = (error: unknown): EngineError => (error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)))

/** The fresh first page placed on top of what was already read; if more than one page slipped in between the two, it starts over. */
function mergeFirst(previous: State, page: AuditPage): State {
  const fresh = page.entries
  if (fresh.length === 0) return { ...previous, loading: false, error: null }
  const oldTop = previous.entries[0]?.id ?? 0
  const freshOldest = fresh[fresh.length - 1]!.id
  if (page.next_cursor !== null && freshOldest > oldTop) return { ...INITIAL, entries: fresh, cursor: page.next_cursor, loading: false, marks: marksOf(page) }
  const older = previous.entries.filter((e) => e.id < freshOldest)
  const merged = [...fresh, ...older]
  const marks = marksOf(page, previous.marks)
  const cursor = older.length > 0 ? previous.cursor : page.next_cursor
  // The oldest are released only where a read page ends, to continue with the cursor the engine gave there:
  // «more» continues right after the last one that remains, with no gaps or repeats. With «more» on its way nothing is cut: its
  // page follows the current cursor and is added whole on arrival.
  const keep = Math.max(AUDIT_KEEP, previous.reach)
  if (merged.length > keep && !previous.loadingMore) {
    const cut = merged.findIndex((e, i) => i >= keep - 1 && marks.has(e.id))
    if (cut >= 0 && cut < merged.length - 1) {
      const entries = merged.slice(0, cut + 1)
      const kept = new Map(entries.filter((e) => marks.has(e.id)).map((e) => [e.id, marks.get(e.id)!]))
      return { ...previous, entries, cursor: marks.get(merged[cut]!.id)!, loading: false, error: null, marks: kept }
    }
  }
  return { ...previous, entries: merged, cursor, loading: false, error: null, marks }
}

/**
 * Reads the engine's audit log (`GET …/audit`) by pages and keeps it up to date: when the change stream reports a
 * write it reads the first page again and puts it on top of what was already read, without reloading the page or losing what
 * the person had already loaded. What the engine does not return (denied screens or fields) is not there and is not attempted.
 */
export function useAudit(options: UseAuditOptions = {}): UseAuditResult {
  const { client, appId, atoms, info } = useEngine()
  const { writeVersion, resyncVersion } = useChangeCounters()
  const { group, person, client: aiClient, screen } = options
  const limit = options.limit ?? 25
  const [state, setState] = useState<State>(INITIAL)
  const control = useRef({ generation: 0, inflight: false, pending: null as Mode | null, last: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined })
  const minRefetchMs = info?.limits.min_refetch_ms ?? 250
  const minRefetch = useRef(minRefetchMs)
  minRefetch.current = minRefetchMs

  const readFirst = useCallback(
    async (mode: Mode) => {
      const c = control.current
      const generation = c.generation
      c.inflight = true
      c.last = Date.now()
      try {
        const page = await client.listAudit(appId, { group, person, client: aiClient, screen, limit })
        if (generation !== c.generation) return
        setState((previous) =>
          mode === 'replace' || previous.entries.length === 0
            ? // If the list is still where it was, the "more" page that is on its way still belongs to it.
              { entries: page.entries, cursor: page.next_cursor, loading: false, loadingMore: previous.loadingMore && page.next_cursor === previous.cursor, error: null, reach: page.entries.length, marks: marksOf(page) }
            : mergeFirst(previous, page),
        )
      } catch (error) {
        if (generation !== c.generation) return
        setState((previous) => ({ ...previous, loading: false, error: asError(error) }))
      } finally {
        if (generation === c.generation) {
          c.inflight = false
          const next = c.pending
          c.pending = null
          if (next) schedule(next)
        }
      }
    },
    // `schedule` is declared below with `readFirst`; both live in the same cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, appId, group, person, aiClient, screen, limit],
  )

  const scheduleRef = useRef<(mode: Mode) => void>(() => {})
  const schedule = (mode: Mode) => scheduleRef.current(mode)
  scheduleRef.current = (mode) => {
    const c = control.current
    if (c.inflight || c.timer !== undefined) {
      c.pending = c.pending === 'replace' || mode === 'replace' ? 'replace' : 'merge'
      return
    }
    const wait = Math.max(0, c.last + minRefetch.current - Date.now())
    if (wait === 0) {
      void readFirst(mode)
      return
    }
    c.timer = setTimeout(() => {
      c.timer = undefined
      const chosen: Mode = c.pending === 'replace' || mode === 'replace' ? 'replace' : 'merge'
      c.pending = null
      void readFirst(chosen)
    }, wait)
  }

  // Another filter, another list: it starts from scratch and whatever was on its way is discarded.
  useEffect(() => {
    const c = control.current
    c.generation += 1
    c.inflight = false
    c.pending = null
    c.last = 0
    clearTimeout(c.timer)
    c.timer = undefined
    setState(INITIAL)
    void readFirst('replace')
    return () => {
      c.generation += 1
      clearTimeout(c.timer)
      c.timer = undefined
    }
  }, [readFirst])

  // A write (or a "re-read everything", or an atoms change that could alter what is visible) reads the first page again.
  const seen = useRef({ writeVersion, resyncVersion, atoms, atomsWrite: writeVersion })
  useEffect(() => {
    const was = seen.current
    const newAtoms = was.atoms !== atoms
    seen.current = { writeVersion, resyncVersion, atoms, atomsWrite: newAtoms ? writeVersion : was.atomsWrite }
    // Atoms re-read without any notice (when the stream opened) that came back identical: there is nothing to redo.
    const sameAtoms = newAtoms && was.atomsWrite === writeVersion && JSON.stringify(was.atoms) === JSON.stringify(atoms)
    // The first read of the atoms (from empty to full) does not change what is shown: nothing is redone because of it.
    if (was.resyncVersion !== resyncVersion || (newAtoms && !sameAtoms && was.atoms.length > 0)) scheduleRef.current('replace')
    else if (was.writeVersion !== writeVersion) scheduleRef.current('merge')
  }, [writeVersion, resyncVersion, atoms])

  const cursorRef = useRef<string | null>(null)
  cursorRef.current = state.cursor
  const loadMore = useCallback(() => {
    const c = control.current
    const cursor = cursorRef.current
    if (!cursor) return
    const generation = c.generation
    setState((previous) => (previous.loadingMore ? previous : { ...previous, loadingMore: true }))
    client
      .listAudit(appId, { group, person, client: aiClient, screen, limit, cursor })
      .then((page) => {
        if (generation !== c.generation) return
        setState((previous) => {
          // If the list started over in the meantime (more than one page slipped in), this page no longer follows what
          // is shown: appending it would leave a gap. It is discarded; "more" asks again from the new list's cursor.
          if (previous.cursor !== cursor) return { ...previous, loadingMore: false }
          const known = new Set(previous.entries.map((e) => e.id))
          const entries = [...previous.entries, ...page.entries.filter((e) => !known.has(e.id))]
          return { ...previous, entries, cursor: page.next_cursor, loadingMore: false, error: null, reach: entries.length, marks: marksOf(page, previous.marks) }
        })
      })
      .catch((error) => {
        if (generation !== c.generation) return
        setState((previous) => ({ ...previous, loadingMore: false, error: asError(error) }))
      })
  }, [client, appId, group, person, aiClient, screen, limit])

  const refetch = useCallback(() => scheduleRef.current('replace'), [])

  return { entries: state.entries, loading: state.loading, loadingMore: state.loadingMore, error: state.error, hasMore: state.cursor !== null, loadMore, refetch }
}
