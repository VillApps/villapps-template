import { useEffect, useRef } from 'react'
import { AttributionControl, Map as MapLibre, Marker, NavigationControl, setWorkerUrl, type IControl, type StyleSpecification } from 'maplibre-gl'
// The worker is a single file without imports: Vite serves it as is in development and copies it in the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { directionOf } from '../i18n/direction'
import { useI18n, type Translate } from '../i18n/I18n'

// The map canvas. It goes in its own chunk (`lazy` in `MapField`): nobody else imports values from `maplibre-gl`.
setWorkerUrl(workerUrl)

export interface MapPoint {
  lat: number
  lng: number
}

/** Zoom with which a field that already has a point opens; without one the world is shown. */
export const POINT_ZOOM = 15
const WORLD_ZOOM = 1
/** How long the style is awaited before saying the provider does not respond (if it arrives later, it is drawn). */
export const STYLE_WAIT_MS = 15_000
/** Without sources or layers: it requests nothing. The color is set by the box, so in dark mode there is no white rectangle. */
const EMPTY_STYLE: StyleSpecification = { version: 8, sources: {}, layers: [] }

/** The live maps, by the id of their control: the checks in the app talk to them without a real pointer. */
function liveMaps(): Map<string, MapLibre> {
  const w = window as unknown as { __villappsMaps?: Map<string, MapLibre> }
  return (w.__villappsMaps ??= new Map())
}

const valid = (p: MapPoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180

/** A tap on a copy of the world brings a longitude outside ±180: it is brought back to the real world. */
const wrapped = ({ lat, lng }: MapPoint): MapPoint => ({ lat, lng: lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180 })

/** The map only requests from the server of the current background, and nothing while there is no accepted one. */
function onlyTo(host: string | null, url: string): { url: string } {
  const target = new URL(url, window.location.href)
  if (target.protocol !== 'data:' && target.protocol !== 'blob:' && target.host !== host) throw new Error('The map only asks its provider.')
  return { url }
}

const labelsOf = (t: Translate): Record<string, string> => ({
  'Map.Title': t('map.title'),
  'NavigationControl.ZoomIn': t('map.zoom_in'),
  'NavigationControl.ZoomOut': t('map.zoom_out'),
  'AttributionControl.ToggleAttribution': t('map.attribution'),
})

/** MapLibre reads its texts when mounting each control: here they are set again in the current language. */
function relabel(map: MapLibre, t: Translate) {
  const put = (selector: string, text: string) => {
    for (const element of map.getContainer().querySelectorAll(selector)) {
      element.setAttribute('title', text)
      element.setAttribute('aria-label', text)
    }
  }
  put('.maplibregl-ctrl-zoom-in', t('map.zoom_in'))
  put('.maplibregl-ctrl-zoom-out', t('map.zoom_out'))
  put('.maplibregl-ctrl-attrib-button', t('map.attribution'))
  map.getCanvas().setAttribute('aria-label', t('map.title'))
}

function markerElement(): HTMLElement {
  const element = document.createElement('div')
  element.setAttribute('data-map-marker', '')
  // Inline as MapLibre sets it: in the layer's flow the marker would end up shifted from its coordinate.
  element.style.cssText = 'position:absolute;top:0;left:0;width:14px;height:14px'
  const dot = document.createElement('span')
  dot.className = 'map-point'
  element.append(dot)
  // Tapping the marker is not tapping the map: it does not move it.
  element.addEventListener('click', (e) => e.stopPropagation())
  return element
}

interface Props {
  inputId: string
  place: MapPoint | null
  editable: boolean
  onPick: (point: MapPoint) => void
  /** The style of the accepted background and its server; `null`, the empty box. */
  styleUrl: string | null
  host: string | null
  onCanvasFailed: () => void
  onStyleFailed: (failed: boolean) => void
}

export default function MapCanvas(props: Props) {
  const { t, language } = useI18n()
  const { inputId, place, editable, styleUrl, host } = props
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre | null>(null)
  const marker = useRef<Marker | null>(null)
  /** The person already panned, zoomed or set a point: their view is not framed again. */
  const touched = useRef(false)
  /** The provider's style is being awaited. */
  const waiting = useRef(false)
  const latest = useRef({ ...props, t })
  latest.current = { ...props, t }

  useEffect(() => {
    const container = box.current!
    let m: MapLibre
    try {
      m = new MapLibre({
        container,
        style: EMPTY_STYLE,
        center: [0, 0],
        zoom: WORLD_ZOOM,
        attributionControl: false,
        locale: labelsOf(latest.current.t),
        transformRequest: (url) => onlyTo(latest.current.host, url),
      })
    } catch {
      // Without WebGL: the card carries on and says so.
      latest.current.onCanvasFailed()
      return
    }
    map.current = m
    touched.current = false
    const byPerson = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) touched.current = true
    }
    m.on('movestart', byPerson)
    m.on('zoomstart', byPerson)
    m.on('click', (e) => pick(e.lngLat))
    m.on('style.load', () => {
      if (!waiting.current) return
      waiting.current = false
      latest.current.onStyleFailed(false)
    })
    // Only a style that does not arrive removes the background; a single tile leaves its gap. The error is not written to
    // the console: it carries the address, with the owner's key.
    m.on('error', () => {
      if (!waiting.current) return
      waiting.current = false
      latest.current.onStyleFailed(true)
      m.setStyle(EMPTY_STYLE, { diff: false })
    })
    let size = { width: container.clientWidth, height: container.clientHeight }
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const now = { width: container.clientWidth, height: container.clientHeight }
            if (now.width === 0 || now.height === 0 || (now.width === size.width && now.height === size.height)) return
            size = now
            const seen = latest.current.place !== null && inView(m, latest.current.place)
            m.resize()
            if (!touched.current) frame()
            else if (seen) bringIntoView()
          })
    observer?.observe(container)
    return () => {
      observer?.disconnect()
      marker.current?.remove()
      marker.current = null
      map.current = null
      m.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pick = (at: MapPoint) => {
    const point = wrapped(at)
    if (!latest.current.editable || !valid(point)) return putBack()
    touched.current = true
    latest.current.onPick(point)
  }

  /** What was not accepted does not move the point: the marker goes back to its value (it was released when it could no longer be changed). */
  const putBack = () => {
    const p = latest.current.place
    if (p) marker.current?.setLngLat([p.lng, p.lat])
  }

  const frame = () => {
    const p = latest.current.place
    if (p) map.current?.jumpTo({ center: [p.lng, p.lat], zoom: POINT_ZOOM })
  }

  /** Brings the view to the point only if it is not visible, without changing the zoom. */
  const bringIntoView = () => {
    const p = latest.current.place
    const m = map.current
    if (m && p && !inView(m, p)) m.jumpTo({ center: [p.lng, p.lat] })
  }

  useEffect(() => {
    const m = map.current
    if (!m) return
    const maps = liveMaps()
    maps.set(inputId, m)
    return () => {
      if (maps.get(inputId) === m) maps.delete(inputId)
    }
  }, [inputId])

  // The background: when accepted, when the provider changes and when it is turned off.
  useEffect(() => {
    const m = map.current
    if (!m || styleUrl === null) return
    waiting.current = true
    latest.current.onStyleFailed(false)
    m.setStyle(styleUrl, { diff: false })
    const timer = setTimeout(() => {
      if (waiting.current) latest.current.onStyleFailed(true)
    }, STYLE_WAIT_MS)
    return () => {
      clearTimeout(timer)
      waiting.current = false
      if (map.current === m) m.setStyle(EMPTY_STYLE, { diff: false })
    }
  }, [styleUrl, host])

  const { lat, lng } = place ?? { lat: null, lng: null }
  useEffect(() => {
    const m = map.current
    if (!m) return
    if (lat === null || lng === null) {
      marker.current?.remove()
      marker.current = null
      return
    }
    if (marker.current) {
      marker.current.setLngLat([lng, lat])
      bringIntoView()
      return
    }
    const added = new Marker({ element: markerElement(), anchor: 'center', draggable: latest.current.editable }).setLngLat([lng, lat]).addTo(m)
    added.on('dragend', () => pick(added.getLngLat()))
    marker.current = added
    if (touched.current) bringIntoView()
    else frame()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng])

  useEffect(() => {
    marker.current?.setDraggable(editable)
    marker.current?.getElement().classList.toggle('map-marker-fixed', !editable)
  }, [editable, lat, lng])

  // The controls go on the end side of the reading direction; the map is geography and is not mirrored.
  const direction = directionOf(language)
  useEffect(() => {
    const m = map.current
    if (!m) return
    const side = direction === 'rtl' ? 'left' : 'right'
    const controls: IControl[] = [new NavigationControl({ showCompass: false }), new AttributionControl({ compact: true })]
    m.addControl(controls[0]!, `top-${side}`)
    // The attribution is always mounted: its text comes from the provider's style.
    m.addControl(controls[1]!, `bottom-${side}`)
    return () => {
      if (map.current === m) for (const control of controls) m.removeControl(control)
    }
  }, [direction])

  useEffect(() => {
    if (map.current) relabel(map.current, latest.current.t)
  }, [language, direction])

  return <div ref={box} className="map-canvas" dir="ltr" />
}

/** Whether the point falls within what is visible, in the copy of the world that is in view. */
function inView(m: MapLibre, { lat, lng }: MapPoint): boolean {
  return m.getBounds().contains([lng + 360 * Math.round((m.getCenter().lng - lng) / 360), lat])
}
