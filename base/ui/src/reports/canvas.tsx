import { useContext, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { ChartFrameContext } from './frame'

export const W = 640
export const H = 300

/** What was dragged, in fractions (0 to 1) of the drawing area, and the wheel with Ctrl or ⌘. */
export interface Brush {
  axis: 'x' | 'y' | 'xy'
  area: { x0: number; y0: number; x1: number; y1: number }
  onBrush: (range: { x: [number, number]; y: [number, number] }) => void
  onWheel: (dir: 'in' | 'out', at: { x: number; y: number }) => void
}

/** Less than this (in drawing units) is a click, not a drag. */
const DRAG_MIN = 6

const unit = (v: number) => Math.min(1, Math.max(0, v))

/**
 * The canvas of the base charts. If its marks open something it is a group (a screen reader enters them) with
 * a single Tab stop: the arrows, Home and End go from mark to mark. The data area is never mirrored, not even in
 * a right-to-left language. Dragging zooms only with mouse or pen: a finger scrolls the page.
 */
export function Canvas({ label, children, height = H, width = W, brush }: { label: string; children: ReactNode; height?: number; width?: number; brush?: Brush }) {
  const frame = useContext(ChartFrameContext)
  const svg = useRef<SVGSVGElement>(null)
  const start = useRef<{ x: number; y: number; id: number } | null>(null)
  const dragged = useRef(false)
  const [drag, setDrag] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null)
  const setSvg = frame.setSvg
  useEffect(() => {
    setSvg(svg.current)
    return () => setSvg(null)
  }, [setSvg])

  // A single Tab stop: the mark with focus, or the first.
  useEffect(() => {
    const marks = marksOf(svg.current)
    if (marks.length && !marks.some((m) => m.getAttribute('tabindex') === '0')) marks[0]!.setAttribute('tabindex', '0')
  })

  // The wheel with Ctrl or ⌘ (or the touchpad pinch) belongs to zoom; React listens passively and would not let it be stopped.
  const wheel = useRef(brush?.onWheel)
  wheel.current = brush?.onWheel
  const area = useRef(brush?.area)
  area.current = brush?.area
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!wheel.current || !(e.ctrlKey || e.metaKey) || e.deltaY === 0) return
      const p = pointIn(el, e, width, height)
      if (!p) return
      e.preventDefault()
      wheel.current(e.deltaY < 0 ? 'in' : 'out', partOf(p, area.current!))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [width, height])

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    dragged.current = false
    if (!brush || e.button !== 0 || e.pointerType === 'touch') return
    const p = pointIn(e.currentTarget, e, width, height)
    if (p) start.current = { ...p, id: e.pointerId }
  }
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!brush || !start.current) return
    // It was released outside the drawing (without dragging, the pointer is not captured yet): what was started no longer counts.
    if (e.buttons === 0) {
      start.current = null
      setDrag(null)
      return
    }
    const p = pointIn(e.currentTarget, e, width, height)
    if (!p) return
    const far = (brush.axis !== 'y' && Math.abs(p.x - start.current.x) >= DRAG_MIN) || (brush.axis !== 'x' && Math.abs(p.y - start.current.y) >= DRAG_MIN)
    if (!dragged.current && !far) return
    if (!dragged.current) {
      dragged.current = true
      e.currentTarget.setPointerCapture?.(start.current.id)
    }
    setDrag({ a: { x: start.current.x, y: start.current.y }, b: p })
  }
  const finish = (e: PointerEvent<SVGSVGElement>, apply: boolean) => {
    const from = start.current
    start.current = null
    setDrag(null)
    if (!apply || !brush || !from || !dragged.current) return
    const p = pointIn(e.currentTarget, e, width, height)
    if (!p) return
    const a = partOf(from, brush.area)
    const b = partOf(p, brush.area)
    const x: [number, number] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
    const y: [number, number] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
    if ((brush.axis === 'y' || x[1] > x[0]) && (brush.axis === 'x' || y[1] > y[0])) brush.onBrush({ x, y })
  }
  // The click that ends a drag does not open the detail of the mark it landed on.
  const onClickCapture = (e: MouseEvent) => {
    if (!dragged.current) return
    dragged.current = false
    e.stopPropagation()
    e.preventDefault()
  }
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (step === undefined && e.key !== 'Home' && e.key !== 'End') return
    const marks = marksOf(svg.current)
    const i = marks.indexOf(e.target as SVGElement)
    if (i < 0) return
    e.preventDefault()
    marks[e.key === 'Home' ? 0 : e.key === 'End' ? marks.length - 1 : Math.min(marks.length - 1, Math.max(0, i + step!))]!.focus()
  }
  const onFocus = (e: { target: EventTarget }) => {
    const marks = marksOf(svg.current)
    const target = e.target as SVGElement
    if (!marks.includes(target)) return
    for (const m of marks) m.setAttribute('tabindex', m === target ? '0' : '-1')
  }
  const box = drag && brush ? boxOf(drag.a, drag.b, brush) : null
  return (
    <div className="chart-canvas">
      <svg
        ref={svg}
        className={brush ? 'chart-svg brushable' : 'chart-svg'}
        viewBox={`0 0 ${width} ${height}`}
        role={frame.interactive ? 'group' : 'img'}
        aria-label={label}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, true)}
        onPointerCancel={(e) => finish(e, false)}
        onClickCapture={onClickCapture}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
      >
        {children}
        {box ? <rect className="chart-brush" {...box} /> : null}
      </svg>
    </div>
  )
}

const marksOf = (svg: SVGSVGElement | null): SVGElement[] => (svg ? [...svg.querySelectorAll<SVGElement>('.chart-mark.selectable')] : [])

/** A point on the screen in drawing units. */
function pointIn(el: SVGSVGElement, e: { clientX: number; clientY: number }, width: number, height: number): { x: number; y: number } | null {
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return null
  return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height }
}

const partOf = (p: { x: number; y: number }, a: Brush['area']) => ({ x: unit((p.x - a.x0) / (a.x1 - a.x0)), y: unit((p.y - a.y0) / (a.y1 - a.y0)) })

function boxOf(a: { x: number; y: number }, b: { x: number; y: number }, { axis, area }: Brush) {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  const x0 = axis === 'y' ? area.x0 : clamp(Math.min(a.x, b.x), area.x0, area.x1)
  const x1 = axis === 'y' ? area.x1 : clamp(Math.max(a.x, b.x), area.x0, area.x1)
  const y0 = axis === 'x' ? area.y0 : clamp(Math.min(a.y, b.y), area.y0, area.y1)
  const y1 = axis === 'x' ? area.y1 : clamp(Math.max(a.y, b.y), area.y0, area.y1)
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}
