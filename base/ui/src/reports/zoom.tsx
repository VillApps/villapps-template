import { useState } from 'react'
import { useT } from '../i18n/I18n'
import type { Brush } from './canvas'

// A chart's zoom: dragging over the drawing zooms in on that range, Ctrl (or ⌘, or the pinch gesture) with the wheel
// zooms in and out, and the buttons do the same with the keyboard or a finger. In category charts, the
// category axis is zoomed; in the scatter chart, both. The range is remembered by its keys: re-reading does not move it.

/** With fewer categories than this the buttons are not offered (dragging and the wheel always work). */
export const ZOOM_MIN = 6

export interface RangeZoom {
  /** The visible range, `[from, to)`. */
  from: number
  to: number
  total: number
  zoomed: boolean
  set: (from: number, to: number) => void
  reset: () => void
}

const id = (key: string | null) => (key === null ? '\u0000' : `=${key}`)

export function useRangeZoom(keys: Array<string | null>): RangeZoom {
  const [range, setRange] = useState<[string, string] | null>(null)
  const ids = keys.map(id)
  const total = keys.length
  let from = 0
  let to = total
  if (range) {
    const a = ids.indexOf(range[0])
    const b = ids.indexOf(range[1])
    // If an endpoint is no longer there (another filter), everything is shown.
    if (a >= 0 && b >= a) {
      from = a
      to = b + 1
    }
  }
  const zoomed = to - from < total
  return {
    from,
    to,
    total,
    zoomed,
    set: (a, b) => {
      const lo = Math.max(0, Math.min(a, total - 1))
      const hi = Math.max(lo + 1, Math.min(b, total))
      setRange(lo === 0 && hi === total ? null : [ids[lo]!, ids[hi - 1]!])
    },
    reset: () => setRange(null),
  }
}

/** The range halved (or doubled), centered on `at` (0 to 1 of what is visible). */
export function scaled(zoom: Pick<RangeZoom, 'from' | 'to' | 'total'>, factor: 0.5 | 2, at = 0.5): [number, number] {
  const size = zoom.to - zoom.from
  const next = Math.min(zoom.total, factor < 1 ? Math.max(1, Math.ceil(size / 2)) : size * 2)
  const pivot = zoom.from + size * at
  const start = Math.max(0, Math.min(Math.round(pivot - next * at), zoom.total - next))
  return [start, start + next]
}

/** Dragging and the wheel over the drawing, in categories. `axis`: the direction they run along. */
export function brushOf(zoom: RangeZoom, axis: 'x' | 'y', area: Brush['area']): Brush | undefined {
  if (zoom.total < 2) return undefined
  const size = zoom.to - zoom.from
  const at = (v: number) => zoom.from + v * size
  return {
    axis,
    area,
    onBrush: (b) => {
      const [a, c] = axis === 'x' ? b.x : b.y
      zoom.set(Math.floor(at(a) + 1e-9), Math.ceil(at(c) - 1e-9))
    },
    onWheel: (dir, point) => {
      const [a, b] = scaled(zoom, dir === 'in' ? 0.5 : 2, axis === 'x' ? point.x : point.y)
      zoom.set(a, b)
    },
  }
}

export function ZoomBar({ zoom }: { zoom: RangeZoom }) {
  const t = useT()
  if (!zoom.zoomed && zoom.total < ZOOM_MIN) return null
  const size = zoom.to - zoom.from
  const step = Math.max(1, Math.floor(size / 2))
  return (
    <div className="chart-zoom" role="group" aria-label={t('report.zoom')}>
      <button type="button" disabled={size <= 1} onClick={() => zoom.set(...scaled(zoom, 0.5))}>{t('report.zoom.in')}</button>
      {zoom.zoomed ? (
        <>
          <button type="button" onClick={() => zoom.set(...scaled(zoom, 2))}>{t('report.zoom.out')}</button>
          <button type="button" disabled={zoom.from === 0} onClick={() => zoom.set(Math.max(0, zoom.from - step), Math.max(0, zoom.from - step) + size)}>{t('report.zoom.back')}</button>
          <button type="button" disabled={zoom.to === zoom.total} onClick={() => zoom.set(Math.min(zoom.total - size, zoom.from + step), Math.min(zoom.total - size, zoom.from + step) + size)}>{t('report.zoom.forward')}</button>
          <button type="button" onClick={zoom.reset}>{t('report.zoom.reset')}</button>
          <span className="muted" role="status">{t('report.zoom.showing', { from: zoom.from + 1, to: zoom.to, total: zoom.total })}</span>
        </>
      ) : null}
    </div>
  )
}

// — Both axes (scatter) —

export interface Window2D {
  x: [number, number]
  y: [number, number]
}

/** The window halved or doubled, around a point in it (0 to 1 on each axis). */
export function scaledWindow(w: Window2D, factor: number, at = { x: 0.5, y: 0.5 }): Window2D {
  const axis = ([a, b]: [number, number], p: number): [number, number] => {
    const pivot = a + (b - a) * p
    return [pivot - (pivot - a) * factor, pivot + (b - pivot) * factor]
  }
  return { x: axis(w.x, at.x), y: axis(w.y, at.y) }
}

export function ZoomBar2D({ window: w, full, onChange }: { window: Window2D | null; full: Window2D; onChange: (w: Window2D | null) => void }) {
  const t = useT()
  const current = w ?? full
  const out = (next: Window2D) => onChange(next.x[0] <= full.x[0] && next.x[1] >= full.x[1] && next.y[0] <= full.y[0] && next.y[1] >= full.y[1] ? null : next)
  const move = (dx: number, dy: number) => {
    const sx = ((current.x[1] - current.x[0]) / 2) * dx
    const sy = ((current.y[1] - current.y[0]) / 2) * dy
    onChange({ x: [current.x[0] + sx, current.x[1] + sx], y: [current.y[0] + sy, current.y[1] + sy] })
  }
  return (
    <div className="chart-zoom" role="group" aria-label={t('report.zoom')}>
      <button type="button" onClick={() => onChange(scaledWindow(current, 0.5))}>{t('report.zoom.in')}</button>
      {w ? (
        <>
          <button type="button" onClick={() => out(scaledWindow(current, 2))}>{t('report.zoom.out')}</button>
          <button type="button" aria-label={t('report.zoom.left')} onClick={() => move(-1, 0)}>←</button>
          <button type="button" aria-label={t('report.zoom.right')} onClick={() => move(1, 0)}>→</button>
          <button type="button" aria-label={t('report.zoom.up')} onClick={() => move(0, 1)}>↑</button>
          <button type="button" aria-label={t('report.zoom.down')} onClick={() => move(0, -1)}>↓</button>
          <button type="button" onClick={() => onChange(null)}>{t('report.zoom.reset')}</button>
        </>
      ) : null}
    </div>
  )
}
