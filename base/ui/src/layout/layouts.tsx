import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EngineError, PIECES_CAPABILITY, type Layout } from '../../../sdk'
import { useChangeCounters, useEngine } from '../engine/EngineContext'

interface LayoutState {
  layout: Layout | null
  error: EngineError | null
}

interface LayoutsValue {
  states: ReadonlyMap<string, LayoutState>
  /** Changes when it has to be read again; `null` if the engine does not serve layouts. */
  epoch: object | null
  ensure: (screen: string) => void
  put: (layout: Layout) => void
}

const NOTHING: LayoutState = { layout: null, error: null }
const LayoutsContext = createContext<LayoutsValue>({ states: new Map(), epoch: null, ensure: () => {}, put: () => {} })

/** The layouts being read, once per screen. They are read again on every change of the files or of the owner's layout. */
export function LayoutsProvider({ children }: { children: ReactNode }) {
  const { client, appId, info, atoms, loading } = useEngine()
  const { resyncVersion } = useChangeCounters()
  const [states, setStates] = useState<ReadonlyMap<string, LayoutState>>(new Map())
  const served = info?.capabilities.includes(PIECES_CAPABILITY) ?? false
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const epoch = useMemo(() => (served && !loading ? {} : null), [served, loading, client, appId, atoms, resyncVersion])
  const asked = useRef(new Map<string, object>())

  const set = useCallback((screen: string, state: LayoutState) => setStates((previous) => new Map(previous).set(screen, state)), [])
  const ensure = useCallback(
    (screen: string) => {
      if (!epoch || asked.current.get(screen) === epoch) return
      asked.current.set(screen, epoch)
      const current = () => asked.current.get(screen) === epoch
      client.getLayout(appId, screen).then(
        (layout) => {
          if (current()) set(screen, { layout, error: null })
        },
        (error) => {
          if (current()) set(screen, { layout: null, error: error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)) })
        },
      )
    },
    [client, appId, epoch, set],
  )
  const value = useMemo<LayoutsValue>(() => ({ states, epoch, ensure, put: (layout) => set(layout.screen, { layout, error: null }) }), [states, epoch, ensure, set])
  return <LayoutsContext.Provider value={value}>{children}</LayoutsContext.Provider>
}

/** The current layout of a capture screen. While it is being read (or when there is none), the screen is drawn as usual. */
export function useLayout(screen: string): LayoutState & { put: (layout: Layout) => void } {
  const { states, ensure, put } = useContext(LayoutsContext)
  useEffect(() => ensure(screen), [ensure, screen])
  return { ...(states.get(screen) ?? NOTHING), put }
}
