import type { LiveRequest, WindowForm, WindowList, WindowResult, WindowTarget } from '../../../sdk'

// The bridge between the AI's commands (go to a screen, say what is in view) and what the page has mounted.
// It knows nothing about React or the engine: the open screen, list and form are noted here, and a pending arrival
// is fulfilled by the piece that mounts its screen, with the same code as its buttons.

/**
 * How long the engine waits for the window to arrive; after that, the arrival is considered failed and stops getting in
 * the way.
 */
export const ARRIVAL_TIMEOUT_MS = 10_000

/** The list in view: what it says about itself (`null` if it has nothing read yet). */
export interface ListPart {
  report(): (Omit<WindowList, never> & { cut: boolean }) | null
}

/** The open form: which screen, its title and what it says about itself. */
export interface FormPart {
  screen: string
  title: string
  report(): WindowForm & { cut: boolean }
}

/** Where the page is, as the shell paints it. */
export interface Place {
  kind: 'screen' | 'own_view' | 'view' | 'other'
  /** The written address (empty: the home one). */
  route: string
  screen?: string
  view?: 'home' | 'activity'
  title?: string
}

/** What the shell lends to the bridge. */
export interface PersonHost {
  place: Place
  navigate(route: string): void
  /** The screens of the person's menu. */
  menu: ReadonlySet<string>
  /** Can the page paint this screen? */
  canShow(screen: string): boolean
  /** Is it a custom view (it has no base list or form)? */
  isOwnView(screen: string): boolean
  /** The address of each view of the app; `null` if it has none. */
  viewRoute(view: 'home' | 'activity'): string | null
}

/** Where to go: what an AI command asks for or, if the person is handling a live capture, its form. */
export type BridgeTarget = WindowTarget & { live?: LiveRequest }

/** A pending arrival: the piece that mounts its screen fulfills it and finishes it with `settle`. */
export interface Arrival {
  key: number
  target: BridgeTarget
  settle(result: WindowResult): void
}

const SEEDED = ['record', 'proposal', 'search', 'filter', 'order', 'live'] as const

export class PersonBridge {
  private host: PersonHost | null = null
  private lists: ListPart[] = []
  private forms: FormPart[] = []
  private busy = 0
  private pending: (Arrival & { direct: boolean; from: string; seen: boolean; done: boolean }) | null = null
  private listeners = new Set<() => void>()
  private keys = 0

  setHost(host: PersonHost | null): void {
    this.host = host
  }

  get place(): Place | null {
    return this.host?.place ?? null
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }

  // — what is in view —
  registerList(part: ListPart): () => void {
    this.lists.push(part)
    return () => {
      this.lists = this.lists.filter((p) => p !== part)
    }
  }

  registerForm(part: FormPart): () => void {
    this.forms.push(part)
    this.notify()
    return () => {
      this.forms = this.forms.filter((p) => p !== part)
      this.notify()
    }
  }

  get list(): ListPart | null {
    return this.lists[this.lists.length - 1] ?? null
  }

  get form(): FormPart | null {
    return this.forms[this.forms.length - 1] ?? null
  }

  /** The person is arranging the layout: there is no form to count, but they are not taken out of there either. */
  registerBusy = (): (() => void) => {
    this.busy++
    this.notify()
    return () => {
      this.busy--
      this.notify()
    }
  }

  get formOpen(): boolean {
    return this.forms.length > 0 || this.busy > 0
  }

  // — arriving at a place —
  /** Is it a custom view? It has no base form to open. */
  isOwnView(screen: string): boolean {
    return this.host?.isOwnView(screen) ?? false
  }

  /** The arrival that the capture screen `screen` must fulfill; `null` if none. */
  arrivalFor(screen: string): Arrival | null {
    return this.pending && !this.pending.direct && this.pending.target.screen === screen ? this.pending : null
  }

  /**
   * Takes the page to `target`, with the window's checks: never on top of an open form, and only to what is in the
   * menu (`anyScreen`: the person opens a proposal of a screen that is not in it themselves).
   * It finishes on arrival, or with the reason it did not arrive.
   */
  go(target: BridgeTarget, options: { anyScreen?: boolean } = {}): Promise<WindowResult> {
    const host = this.host
    if (!host) return Promise.resolve('window_failed')
    if (this.pending) return Promise.resolve('window_busy')
    if (this.formOpen) return Promise.resolve('form_open')
    let route: string
    let direct = true
    if (target.view) {
      const found = host.viewRoute(target.view)
      if (found === null) return Promise.resolve('view_not_available')
      route = found
    } else if (target.screen) {
      if (!host.canShow(target.screen) || !(options.anyScreen || host.menu.has(target.screen))) return Promise.resolve('screen_not_shown')
      route = target.screen
      direct = host.isOwnView(target.screen)
      // A custom view is app code: it has no list to filter or form to open.
      if (direct && SEEDED.some((key) => target[key] !== undefined)) return Promise.resolve('window_failed')
    } else return Promise.resolve('window_failed')
    return new Promise<WindowResult>((resolve) => {
      const timer = setTimeout(() => arrival.settle('window_failed'), ARRIVAL_TIMEOUT_MS)
      const arrival = {
        key: ++this.keys,
        target,
        direct,
        from: placeKey(host.place),
        seen: false,
        done: false,
        settle: (result: WindowResult) => {
          if (arrival.done) return
          arrival.done = true
          clearTimeout(timer)
          if (this.pending === arrival) this.pending = null
          resolve(result)
          this.notify()
        },
      }
      this.pending = arrival
      this.notify()
      host.navigate(route)
      this.placeChanged()
    })
  }

  /**
   * The shell painted another place (or the same): the arrival is fulfilled if it is there, or discarded if the person
   * went elsewhere.
   */
  placeChanged(): void {
    const arrival = this.pending
    const place = this.host?.place
    if (!arrival || !place) return
    const here = arrival.target.view ? place.route === this.host!.viewRoute(arrival.target.view) : place.screen === arrival.target.screen
    if (here) {
      arrival.seen = true
      if (arrival.direct) arrival.settle('arrived')
    } else if (arrival.seen || placeKey(place) !== arrival.from) arrival.settle('show_discarded')
  }
}

const placeKey = (place: Place): string => `${place.route}|${place.screen ?? ''}`
