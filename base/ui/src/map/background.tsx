import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { hasRule, type EngineClient, type MapBackground } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'

// The map background: who draws it, whether the owner turned it off and the first-time notice. There is no MapLibre
// here (it goes in its own chunk): it only decides whether the background can be requested and which one.

/** What a person answered on this screen to a provider (by its server). */
type Answer = 'see' | 'not-now'

interface Snapshot {
  map: MapBackground | null
  answers: Readonly<Record<string, Answer>>
  accepting: boolean
  /** The acceptance could not be saved. */
  problem: boolean
}

/**
 * What the maps of an open screen share: the last engine reading and what was answered in the notice. It is dropped
 * with the screen: "Not now" asks again when it is reopened.
 */
export class MapSession {
  private state: Snapshot = { map: null, answers: {}, accepting: false, problem: false }
  private listeners = new Set<() => void>()
  private asked = 0
  private applied = 0

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  snapshot = () => this.state

  private set(change: Partial<Snapshot>) {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  /** Each question to the engine carries its turn: an old answer does not overwrite a newer one. */
  private async ask(question: () => Promise<MapBackground>): Promise<MapBackground> {
    const turn = ++this.asked
    const map = await question()
    if (turn > this.applied) {
      this.applied = turn
      this.set({ map })
    }
    return map
  }

  read(client: EngineClient, app: string): Promise<MapBackground> {
    return this.ask(() => client.getMap(app))
  }

  /** "View map": it is saved for the server the notice named; if it is already another one, it is read again and the new one's notice comes up. */
  async accept(client: EngineClient, app: string, host: string): Promise<void> {
    if (this.state.accepting) return
    this.set({ accepting: true, problem: false })
    try {
      const map = await this.ask(() => client.acceptMap(app, host))
      if (map.accepted) this.set({ answers: { ...this.state.answers, [map.host]: 'see' } })
    } catch (error) {
      const changed = hasRule(error, 'map_provider_changed')
      const reread = changed && (await this.read(client, app).then(() => true, () => false))
      if (!reread) this.set({ problem: true })
    } finally {
      this.set({ accepting: false })
    }
  }

  notNow(host: string) {
    this.set({ answers: { ...this.state.answers, [host]: 'not-now' }, problem: false })
  }
}

const SessionContext = createContext<MapSession | null>(null)

/** An open screen: its maps share the notice. */
export function MapSessionProvider({ children }: { children: ReactNode }) {
  const [session] = useState(() => new MapSession())
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export type Background =
  | { step: 'loading' | 'not-now' | 'off' | 'failed' }
  | { step: 'notice'; name: string; host: string }
  | { step: 'see'; host: string; styleUrl: string }

function backgroundOf({ map, answers }: Snapshot): Background {
  if (!map) return { step: 'loading' }
  if (map.off) return { step: 'off' }
  if (map.style_url === null) return { step: 'failed' }
  const answer = answers[map.host]
  if (map.accepted || answer === 'see') return { step: 'see', host: map.host, styleUrl: map.style_url }
  if (answer === 'not-now') return { step: 'not-now' }
  return { step: 'notice', name: map.name, host: map.host }
}

/** The background of a map: it is read every time one mounts, without cache, so that turning it off reaches the card opened afterwards. */
export function useMapBackground() {
  const { client, appId } = useEngine()
  const shared = useContext(SessionContext)
  const [own] = useState(() => new MapSession())
  const session = shared ?? own
  const state = useSyncExternalStore(session.subscribe, session.snapshot)
  // Until its own reading this map does not use what another one on the screen already read.
  const [read, setRead] = useState<'loading' | 'done' | 'failed'>('loading')
  useEffect(() => {
    let alive = true
    setRead('loading')
    session.read(client, appId).then(
      () => alive && setRead('done'),
      () => alive && setRead('failed'),
    )
    return () => {
      alive = false
    }
  }, [session, client, appId])
  const background: Background = read === 'done' ? backgroundOf(state) : { step: read }
  const host = background.step === 'notice' ? background.host : null
  const accept = useCallback(() => void (host !== null && session.accept(client, appId, host)), [session, client, appId, host])
  const notNow = useCallback(() => void (host !== null && session.notNow(host)), [session, host])
  return { background, accept, notNow, accepting: state.accepting, problem: state.problem }
}
