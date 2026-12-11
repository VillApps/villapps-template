import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { EngineError, watchWindowCommands, type ProposalSummary, type WindowStatus } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { hasCapability } from '../engine/useEngineRead'
import { PersonBridge, type Arrival, type PersonHost } from './bridge'
import { seeWindow } from './see'

export interface AiPersonState {
  bridge: PersonBridge
  /** The AI's proposals waiting for the person, in order of arrival. */
  proposals: ProposalSummary[]
  /** The proposals could not be read. */
  error: EngineError | null
  /** Which read `proposals` belongs to; `reload` asks for another and returns its number. */
  listed: number
  reload: () => number
  /** This window's command stream; `null` if the engine does not offer it. */
  status: WindowStatus | null
}

// Outside the shell (a piece mounted on its own) there is no window to move and no proposals.
const AiPersonContext = createContext<AiPersonState>({ bridge: new PersonBridge(), proposals: [], error: null, listed: 0, reload: () => 0, status: null })

export function useAiPerson(): AiPersonState {
  return useContext(AiPersonContext)
}

const asError = (error: unknown): EngineError => (error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)))

/**
 * The AI with the person: opens the window's command stream (if the engine offers it), answers them and keeps the
 * proposals up to date. While the change stream is down it does not try; when it comes back (e.g. after the engine
 * restarts) it opens it again. Through the network door it does not exist and the engine says so: it stays unopened.
 */
export function AiPersonProvider({ children }: { children: ReactNode }) {
  const { client, appId, info, connection, loading } = useEngine()
  const bridge = useMemo(() => new PersonBridge(), [])
  const [{ proposals, listed }, setList] = useState<{ proposals: ProposalSummary[]; listed: number }>({ proposals: [], listed: 0 })
  const ticket = useRef(0)
  const [error, setError] = useState<EngineError | null>(null)
  const [status, setStatus] = useState<WindowStatus | null>(null)
  // Until the page has read the app there is no menu or screens to go to.
  const offered = hasCapability(info, 'ai-with-person') && !loading
  const heartbeatSeconds = info?.limits.heartbeat_s
  // Only a drop stops it: the first link and a renewed session (`connecting`) do not.
  const [reachable, setReachable] = useState(false)
  useEffect(() => {
    if (connection === 'live') setReachable(true)
    else if (connection === 'down') setReachable(false)
  }, [connection])

  // A list that arrives after a newer one does not overwrite it.
  const reload = useCallback(() => {
    const mine = ++ticket.current
    client.listProposals(appId).then(
      (next) => {
        if (mine !== ticket.current) return
        setList({ proposals: next, listed: mine })
        setError(null)
      },
      (e) => {
        if (mine === ticket.current) setError(asError(e))
      },
    )
    return mine
  }, [client, appId])

  useEffect(() => {
    if (!offered || !reachable) return
    const stop = watchWindowCommands(
      client,
      appId,
      {
        onShow: (target) => bridge.go(target),
        onSee: () => seeWindow(bridge, document),
        onProposals: reload,
        onStatus: setStatus,
      },
      { heartbeatSeconds },
    )
    return () => {
      stop()
      setStatus(null)
    }
  }, [client, appId, offered, reachable, heartbeatSeconds, bridge, reload])

  const value = useMemo(() => ({ bridge, proposals, listed, error, reload, status }), [bridge, proposals, listed, error, reload, status])
  return <AiPersonContext.Provider value={value}>{children}</AiPersonContext.Provider>
}

/** The shell lends its menu, its address and its place; with each change of place the pending arrival is checked. */
export function usePersonHost(host: PersonHost): void {
  const { bridge } = useAiPerson()
  useLayoutEffect(() => bridge.setHost(host))
  useEffect(() => bridge.placeChanged(), [bridge, host.place.kind, host.place.route, host.place.screen])
  useEffect(() => () => bridge.setHost(null), [bridge])
}

/** The arrival that falls to this capture screen; it changes `key` with each command. */
export function useArrival(screen: string): Arrival | null {
  const { bridge } = useAiPerson()
  return useSyncExternalStore(bridge.subscribe, () => bridge.arrivalFor(screen))
}

/** Is a form open? */
export function useFormOpen(): boolean {
  const { bridge } = useAiPerson()
  return useSyncExternalStore(bridge.subscribe, () => bridge.formOpen)
}

/**
 * While `busy`, the person has something half-done that is not a form: the AI does not take them out of it
 * (`form_open`).
 */
export function useBusyWhen(busy: boolean): void {
  const { bridge } = useAiPerson()
  useEffect(() => (busy ? bridge.registerBusy() : undefined), [bridge, busy])
}
