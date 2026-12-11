import { vi } from 'vitest'

// Fake MapLibre: the tests have no WebGL. It stores what it is asked and lets its events be fired.

type Handler = (event: never) => void
type LngLat = { lng: number; lat: number }

class Evented {
  private handlers: Record<string, Handler[]> = {}
  on(name: string, handler: Handler) {
    ;(this.handlers[name] ??= []).push(handler)
    return this
  }
  fire(name: string, event: unknown = {}) {
    for (const handler of this.handlers[name] ?? []) handler(event as never)
  }
}

/** The maps created, the markers placed and whether this machine has WebGL. */
export const fakes = { maps: [] as Map[], markers: [] as Marker[], webgl: true, workerUrl: '' }

export function resetFakes() {
  fakes.maps = []
  fakes.markers = []
  fakes.webgl = true
}

export const setWorkerUrl = (url: string) => void (fakes.workerUrl = url)

interface Options {
  container: HTMLElement
  style: unknown
  center: [number, number]
  zoom: number
  attributionControl: boolean
  locale: Record<string, string>
  transformRequest: (url: string) => { url: string }
}

export class Map extends Evented {
  center: LngLat
  zoom: number
  /** Every style set on it, the first one being the one it was born with. */
  styles: unknown[]
  removed = false
  readonly canvas = document.createElement('canvas')
  readonly corners: Record<string, Control[]> = { 'top-right': [], 'top-left': [], 'bottom-right': [], 'bottom-left': [] }
  resize = vi.fn()

  constructor(readonly options: Options) {
    super()
    if (!fakes.webgl) throw new Error('Failed to initialize WebGL')
    this.center = { lng: options.center[0], lat: options.center[1] }
    this.zoom = options.zoom
    this.styles = [options.style]
    this.canvas.setAttribute('aria-label', options.locale['Map.Title']!)
    options.container.append(this.canvas)
    fakes.maps.push(this)
  }
  /** The style addresses it was asked for. */
  get urls() {
    return this.styles.filter((style): style is string => typeof style === 'string')
  }
  setStyle(style: unknown) {
    this.styles.push(style)
  }
  jumpTo(to: { center?: [number, number]; zoom?: number }) {
    if (to.center) this.center = { lng: to.center[0], lat: to.center[1] }
    if (to.zoom !== undefined) this.zoom = to.zoom
  }
  getCenter() {
    return this.center
  }
  /** 360° are visible at zoom 0, half for each level. */
  getBounds() {
    const half = 180 / 2 ** this.zoom
    const { lng, lat } = this.center
    return { contains: ([x, y]: [number, number]) => Math.abs(x - lng) <= half && Math.abs(y - lat) <= half }
  }
  getContainer() {
    return this.options.container
  }
  getCanvas() {
    return this.canvas
  }
  addControl(control: Control, corner: string) {
    this.corners[corner]!.push(control)
    this.options.container.append(control.element(this.options.locale))
  }
  removeControl(control: Control) {
    for (const corner of Object.keys(this.corners)) this.corners[corner] = this.corners[corner]!.filter((c) => c !== control)
    control.node?.remove()
  }
  remove() {
    this.removed = true
    this.options.container.replaceChildren()
  }
}

class Control {
  node?: HTMLElement
  constructor(
    readonly kind: string,
    readonly options: unknown,
    private readonly buttons: Array<[className: string, key: string]>,
  ) {}
  element(locale: Record<string, string>) {
    this.node = document.createElement('div')
    for (const [className, key] of this.buttons) {
      const button = document.createElement('button')
      button.className = className
      button.title = locale[key]!
      this.node.append(button)
    }
    return this.node
  }
}

export class NavigationControl extends Control {
  constructor(options: unknown) {
    super('navigation', options, [['maplibregl-ctrl-zoom-in', 'NavigationControl.ZoomIn'], ['maplibregl-ctrl-zoom-out', 'NavigationControl.ZoomOut']])
  }
}
export class AttributionControl extends Control {
  constructor(options: unknown) {
    super('attribution', options, [['maplibregl-ctrl-attrib-button', 'AttributionControl.ToggleAttribution']])
  }
}

export class Marker extends Evented {
  at!: LngLat
  map: Map | null = null
  draggable: boolean
  constructor(private readonly options: { element: HTMLElement; draggable: boolean }) {
    super()
    this.draggable = options.draggable
    fakes.markers.push(this)
  }
  setLngLat([lng, lat]: [number, number]) {
    this.at = { lng, lat }
    return this
  }
  getLngLat() {
    return this.at
  }
  setDraggable(draggable: boolean) {
    this.draggable = draggable
  }
  getElement() {
    return this.options.element
  }
  addTo(map: Map) {
    this.map = map
    map.options.container.append(this.options.element)
    return this
  }
  remove() {
    this.map = null
    this.options.element.remove()
  }
  /** The person drags it and drops it. */
  drop(lng: number, lat: number) {
    this.at = { lng, lat }
    this.fire('dragend')
  }
}
