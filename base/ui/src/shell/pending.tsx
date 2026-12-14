import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { EngineError, PIECES_CAPABILITY, type Home } from '../../../sdk'
import { useToday } from '../capture/useToday'
import { toDrafts, type FilterDraft } from '../capture/filters'
import { screenOf, useAtomIndex, useChangeVersion, useEngine } from '../engine/EngineContext'
import { useSteadyRead } from '../engine/useSteadyRead'
import { useT } from '../i18n/I18n'

/** What a screen is opened with from its pendings; `n` changes with each opening. */
export interface OpenWith {
  screen: string
  drafts: FilterDraft[]
  n: number
}

interface PendingValue {
  /**
   * The accesses and pendings of whoever uses the page; `null` while they are not read or if the engine does not serve
   * them.
   */
  home: Home | null
  error: EngineError | null
  /** Opens a screen's list with the condition of its pendings, as a filter the person can remove. */
  openPending: (screen: string) => void
  openWith: OpenWith | null
}

const PendingContext = createContext<PendingValue>({ home: null, error: null, openPending: () => {}, openWith: null })

export const usePending = () => useContext(PendingContext)

/**
 * Reads the home page (`getHome`) and keeps it up to date: it is re-read when the engine announces a change in a table
 * that some screen counts as pending (or that everything must be re-read) and when the day changes.
 */
export function PendingProvider({ current, navigate, children }: { current: string | null; navigate: (id: string) => void; children: ReactNode }) {
  const { client, appId, info, atoms, loading } = useEngine()
  const today = useToday()
  const [home, setHome] = useState<Home | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [openWith, setOpenWith] = useState<OpenWith | null>(null)
  const served = info?.capabilities.includes(PIECES_CAPABILITY) ?? false
  // With no home page and no screen that declares pendings there is nothing to read.
  const declared = atoms.some((a) => (a.kind === 'screen' && (a.definition as { pending?: unknown } | null)?.pending !== undefined) || (a.kind === 'menu' && (a.definition as { home?: unknown } | null)?.home !== undefined))
  const wanted = served && declared && !loading
  const pause = info?.limits.min_refetch_ms ?? 250
  const index = useAtomIndex()

  useEffect(() => {
    if (wanted) return
    setHome(null)
    setError(null)
  }, [wanted])
  const read = useCallback(
    (alive: () => boolean) =>
      client.getHome(appId, today).then(
        (next) => {
          if (!alive()) return
          setHome(next)
          setError(null)
        },
        (e) => {
          if (!alive()) return
          setHome(null)
          setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
        },
      ),
    [client, appId, today],
  )
  // Only the tables of the screens that declare pending items count, and those of the screens they point to by
  // relation (its filter can test a relation by its label, as in `RecordList`): a write to another table
  // does not change any number.
  const tables = useMemo(() => {
    const found = new Set<string>()
    for (const atom of atoms) {
      const counted = screenOf(atom)
      if (!counted || (counted as { pending?: unknown }).pending === undefined) continue
      if (counted.table) found.add(counted.table)
      for (const f of counted.fields ?? []) {
        const target = f.relation ? screenOf(index.screens.get(f.relation.screen)) : null
        if (target?.table) found.add(target.table)
      }
    }
    return [...found].sort()
  }, [atoms, index])
  const counted = useChangeVersion(...tables)
  // Each change of what is counted is a new version.
  const version = useMemo(() => ({}), [atoms, counted])
  useSteadyRead(wanted ? read : null, version, pause)

  // On going to another screen, the condition is dropped: returning to it through the menu opens its usual list.
  useEffect(() => {
    setOpenWith((previous) => (previous && previous.screen !== current ? null : previous))
  }, [current])

  const value = useMemo<PendingValue>(
    () => ({
      home,
      error,
      openWith,
      openPending: (screen) => {
        const row = home?.pending.find((p) => p.screen === screen)
        if (!row) return
        setOpenWith((previous) => ({ screen, drafts: toDrafts(row.filter.flatMap((c) => ('field' in c ? [c] : []))), n: (previous?.n ?? 0) + 1 }))
        navigate(screen)
      },
    }),
    [home, error, openWith, navigate],
  )
  return <PendingContext.Provider value={value}>{children}</PendingContext.Provider>
}

/** A count as it is shown: up to 99, and "99+" from there on. */
export const countText = (count: number): string => (count > 99 ? '99+' : String(count))

/**
 * The number of pendings next to a menu entry; at 0 (or uncounted) it does not appear. Touching it opens its filtered
 * list.
 */
export function PendingBadge({ screen }: { screen: string }) {
  const { home, openPending } = usePending()
  const t = useT()
  const count = home?.pending.find((p) => p.screen === screen)?.count ?? 0
  if (count === 0) return null
  return (
    <button type="button" className="pending-badge" aria-label={t('pending.count', { n: count })} title={t('pending.count', { n: count })} onClick={() => openPending(screen)}>
      <bdi>{countText(count)}</bdi>
    </button>
  )
}

/** If the pendings could not be counted, the menu says so instead of showing an old number. */
export function PendingFailure() {
  const { error } = usePending()
  const t = useT()
  return error ? (
    <p className="muted pending-failure" role="note" title={error.message}>
      {t('pending.failed')}
    </p>
  ) : null
}
