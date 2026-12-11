import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EngineError, live, LIVE_CAPABILITY, liveRule, newHolder, type LiveExpireReason, type LiveRequest } from '../../../sdk'
import { useAiPerson } from '../ai-person/AiPerson'
import { useEngine } from '../engine/EngineContext'
import { hasCapability } from '../engine/useEngineRead'
import { useT } from '../i18n/I18n'
import { notOffered, useLivePoll } from './useLivePoll'

/** The request this page took. */
export interface HeldRequest {
  request: LiveRequest
  holder: string
  /** It is no longer this page's (it expired, was closed or another device took it): what gets saved belongs to the person. */
  lost: boolean
}

export interface LiveState {
  /** What awaits the person, without what this page already took. */
  requests: LiveRequest[]
  held: HeldRequest | null
  /** The request being attended or denied. */
  busy: string | null
  /** The last thing to tell the person. */
  notice: string | null
  dismiss: () => void
  /** Takes it and opens its form, with the same code as "Review" of a proposal. */
  attend: (request: LiveRequest) => Promise<void>
  decline: (request: LiveRequest) => Promise<void>
  /** The form was closed without saving: it is released. */
  leave: (id: string) => void
  /** It was saved with it. */
  finish: (id: string) => void
  /** What was taken cannot be attended: it says why. */
  expire: (id: string, reason: LiveExpireReason) => void
  /** The record could not be read. */
  openFailed: (id: string, error: EngineError) => void
}

const nothing = () => {}
const LiveContext = createContext<LiveState>({
  requests: [], held: null, busy: null, notice: null, dismiss: nothing, attend: async () => {}, decline: async () => {}, leave: nothing, finish: nothing, expire: nothing, openFailed: nothing,
})

export function useLive(): LiveState {
  return useContext(LiveContext)
}

const RULE_TEXTS: Record<string, string> = {
  live_request_taken: 'live.taken',
  live_request_not_yours: 'live.taken',
  live_request_final: 'live.closed',
  live_request_not_found: 'live.unavailable',
}
const REASON_TEXTS: Record<LiveExpireReason, string> = { record_gone: 'live.record_gone', field_gone: 'live.unavailable', no_permission: 'live.not_allowed' }
/** Why the form was not reached; if the person went elsewhere there is nothing to tell them. */
const ARRIVAL_TEXTS: Record<string, string | null> = { form_open: 'live.finish_form', show_discarded: null }

/**
 * Live capture on the page: it asks what is being requested of the person (only if the engine offers it), lets them
 * take it and open its form, and releases it if the form is closed without saving. It also applies to whoever comes in
 * over the network.
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { client, appId, info, grants, connection, loading } = useEngine()
  const { bridge } = useAiPerson()
  const t = useT()
  const [holder] = useState(newHolder)
  const api = useMemo(() => live(client, appId, holder), [client, appId, holder])
  const [listed, setListed] = useState<LiveRequest[]>([])
  const [held, setHeld] = useState<HeldRequest | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // What this page took, for what happens between two paints, and from which reading of the list it counts.
  const mine = useRef<{ held: HeldRequest; since: number } | null>(null)
  const working = useRef<string | null>(null)
  const ticket = useRef(0)
  // Those being finished, and up to which reading the list predates the last one finishing.
  const ending = useRef(new Set<string>())
  const settled = useRef(0)

  const offered = hasCapability(info, LIVE_CAPABILITY) && !loading
  // Only a drop stops it: the first link and a renewed session (`connecting`) do not.
  const [reachable, setReachable] = useState(false)
  useEffect(() => {
    if (connection === 'live') setReachable(true)
    else if (connection === 'down') setReachable(false)
  }, [connection])

  const hold = useCallback((next: HeldRequest | null) => {
    mine.current = next === null ? null : { held: next, since: ticket.current }
    setHeld(next)
  }, [])

  const read = useCallback(
    async (signal: AbortSignal) => {
      const asked = ++ticket.current
      let answer
      try {
        answer = await api.list({ signal })
      } catch (error) {
        if (notOffered(error)) setListed([])
        throw error
      }
      const now = mine.current
      if (now && asked > now.since) {
        const found = answer.requests.find((r) => r.id === now.held.request.id)
        // The list no longer brings it as ours but it awaits anyone: it is taken again.
        if (found && !found.taken_by_me) void api.take(found.id).catch(nothing)
        if ((found === undefined) !== now.held.lost) {
          now.held = { ...now.held, lost: found === undefined }
          setHeld(now.held)
        }
      }
      // One that was taken and could not be released (or whose response was lost) does not stay taken without a form.
      for (const r of answer.requests) if (r.taken_by_me && r.id !== mine.current?.held.request.id && r.id !== working.current && !ending.current.has(r.id)) void api.release(r.id).catch(nothing)
      if (asked > settled.current) setListed(answer.requests.filter((r) => !ending.current.has(r.id)))
      return answer.poll_ms
    },
    // `grants`: if what was granted changes, it asks again even if it was denied before.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, grants],
  )
  const poke = useLivePoll(offered && reachable ? read : null, held !== null && !held.lost)
  useEffect(() => {
    if (!offered) setListed([])
  }, [offered])

  const release = useCallback((id: string, keepalive = false) => void api.release(id, { keepalive }).catch(nothing), [api])

  // When the page (or the app) is closed, what was taken is released: otherwise it waits to expire. If the browser keeps
  // it and the person returns to it, their form is still the request's: the reading takes it again or says it was lost.
  useEffect(() => {
    const hidden = () => {
      if (mine.current) release(mine.current.held.request.id, true)
    }
    window.addEventListener('pagehide', hidden)
    window.addEventListener('pageshow', poke)
    return () => {
      window.removeEventListener('pagehide', hidden)
      window.removeEventListener('pageshow', poke)
    }
  }, [release, poke])
  useEffect(
    () => () => {
      const now = mine.current
      if (!now) return
      hold(null)
      release(now.held.request.id)
    },
    [hold, release],
  )

  const say = useCallback(
    (error: unknown) => {
      const rule = liveRule(error)
      const key = rule === null ? undefined : RULE_TEXTS[rule]
      setNotice(key ? t(key) : error instanceof EngineError && error.status !== 0 ? error.message : t('live.failed'))
    },
    [t],
  )

  /** It finished: it leaves the list, also from the readings already under way. */
  const drop = useCallback(
    (id: string) => {
      if (mine.current?.held.request.id === id) hold(null)
      settled.current = ticket.current
      setListed((previous) => previous.filter((r) => r.id !== id))
    },
    [hold],
  )
  const leave = useCallback(
    (id: string) => {
      if (mine.current?.held.request.id !== id) return
      hold(null)
      release(id)
      poke()
    },
    [hold, release, poke],
  )
  const finish = useCallback(
    (id: string) => {
      drop(id)
      poke()
    },
    [drop, poke],
  )
  const expire = useCallback(
    (id: string, reason: LiveExpireReason) => {
      if (mine.current?.held.request.id !== id) return
      drop(id)
      setNotice(t(REASON_TEXTS[reason]))
      ending.current.add(id)
      void api
        .expire(id, reason)
        .catch(nothing)
        .finally(() => {
          ending.current.delete(id)
          settled.current = ticket.current
          poke()
        })
    },
    [api, drop, poke, t],
  )
  const openFailed = useCallback(
    (id: string, error: EngineError) => {
      if (error.status === 404) expire(id, 'record_gone')
      else if (error.status === 403) expire(id, 'no_permission')
      else {
        if (mine.current?.held.request.id === id) setNotice(t('live.not_opened'))
        leave(id)
      }
    },
    [expire, leave, t],
  )

  const attend = useCallback(
    async (request: LiveRequest) => {
      if (working.current !== null) return
      // What the person has half done takes precedence: it is not even taken.
      if (bridge.formOpen) return setNotice(t('live.finish_form'))
      working.current = request.id
      setBusy(request.id)
      setNotice(null)
      try {
        const taken = await api.take(request.id)
        hold({ request: taken, holder, lost: false })
        const result = await bridge.go({ screen: taken.screen, ...(taken.record === null ? {} : { record: taken.record }), live: taken }, { anyScreen: true })
        if (result !== 'arrived' && mine.current?.held.request.id === taken.id) {
          const text = result in ARRIVAL_TEXTS ? ARRIVAL_TEXTS[result]! : 'live.not_opened'
          if (text !== null) setNotice(t(text))
          leave(taken.id)
        }
      } catch (error) {
        say(error)
      } finally {
        working.current = null
        setBusy(null)
        poke()
      }
    },
    [api, bridge, hold, holder, leave, poke, say, t],
  )
  const decline = useCallback(
    async (request: LiveRequest) => {
      if (working.current !== null) return
      working.current = request.id
      setBusy(request.id)
      setNotice(null)
      try {
        await api.decline(request.id)
        drop(request.id)
      } catch (error) {
        say(error)
        // It is gone or already someone else's: it stops being this page's.
        if (liveRule(error) !== null) drop(request.id)
      } finally {
        working.current = null
        setBusy(null)
        poke()
      }
    },
    [api, drop, poke, say],
  )
  const dismiss = useCallback(() => setNotice(null), [])

  const value = useMemo<LiveState>(
    () => ({ requests: listed.filter((r) => r.id !== held?.request.id), held, busy, notice, dismiss, attend, decline, leave, finish, expire, openFailed }),
    [listed, held, busy, notice, dismiss, attend, decline, leave, finish, expire, openFailed],
  )
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>
}
