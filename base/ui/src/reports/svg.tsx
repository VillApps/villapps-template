import type { ReactNode } from 'react'
import { Canvas, H, W, type Brush } from './canvas'
import type { Mark } from './highlight'
import { linear, niceScale } from './layout'
import type { ChartColor, Formatter, NumberFormat, Series } from './types'

// Drawing pieces shared by the base charts, hand-written SVG (no library): canvas, axes, legend and the category plane
// shared by bars, lines, areas, combo, Pareto, waterfall and histogram. Colors are CSS variables (`--chart-1` …
// `--chart-8`) that also change in dark mode. Each mark carries its `<title>` (the hover tooltip) and, if the chart
// opens a detail view, it can be chosen with a click or with the keyboard.

export const PALETTE = Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`)
const NAMED: Record<ChartColor, string> = { teal: PALETTE[0]!, sage: PALETTE[1]!, amber: PALETTE[2]!, terracotta: PALETTE[3]! }

export const colorOf = (series: Pick<Series, 'color'> | undefined, i: number): string => (series?.color ? NAMED[series.color] : PALETTE[i % PALETTE.length]!)
export { Canvas, H, W } from './canvas'
export { Legend } from './legend'
export const TONES = { good: 'var(--chart-good)', warn: 'var(--chart-warn)', bad: 'var(--chart-bad)', none: 'var(--muted)' }

/** Props of a mark that can be chosen: click, Enter or space. */
export function selectable(onSelect: (() => void) | undefined): Record<string, unknown> {
  if (!onSelect) return {}
  return {
    role: 'button',
    // The canvas leaves a single Tab stop and moves focus with the arrow keys (`canvas.tsx`).
    tabIndex: -1,
    className: 'chart-mark selectable',
    onClick: onSelect,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onSelect()
      }
    },
  }
}

/** Trims a long label for the axis; the full one goes in the tooltip. */
export const short = (text: string, max = 14) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

export interface Layer {
  kind: 'bar' | 'line' | 'area' | 'range'
  name: string
  color: string
  /** One value per category; in `range`, from where to where. */
  values: Array<number | null> | Array<[number, number] | null>
  axis?: 'left' | 'right'
  format?: NumberFormat
  /** Layers with the same `stack` are stacked. */
  stack?: string
  /** Color per category (waterfall, goal). */
  colors?: Array<string | undefined>
  /** Tooltip text per category, if the value is not enough. */
  tips?: Array<string | undefined>
  /** What is highlighted, per category. */
  marks?: Array<Mark | undefined>
}

/**
 * The category plane: one band per category on `x` (on `y` if horizontal) and one or two value axes.
 * Grouped or stacked bars, lines, areas and floating bars (`range`). `onSelect(i)` opens the detail of category i.
 */
export function CategoryPlot(props: {
  label: string
  categories: string[]
  layers: Layer[]
  format: Formatter
  horizontal?: boolean
  onSelect?: (i: number) => void
  /** Fixed domain of the right axis (e.g. 0 to 100 in Pareto's cumulative %). */
  rightDomain?: [number, number]
  rightFormat?: NumberFormat
  /** Reference lines on the right axis (Pareto's mark). */
  rightRules?: number[]
  /** Bars touching each other (histogram). */
  touching?: boolean
  /** The zoom requested by dragging or the wheel over the drawing, according to the area it occupies. */
  brush?: (area: Brush['area']) => Brush | undefined
}) {
  const { categories, layers, format, horizontal = false } = props
  const n = Math.max(categories.length, 1)
  const highlighted = layers.some((l) => l.marks?.some(Boolean))
  const margin = horizontal ? { top: 10, right: highlighted ? 110 : 20, bottom: 26, left: 110 } : { top: highlighted ? 24 : 10, right: layers.some((l) => l.axis === 'right') ? 54 : 16, bottom: 46, left: 64 }
  const plotW = W - margin.left - margin.right
  const plotH = H - margin.top - margin.bottom

  // Stacked totals per category, for the domain of each axis.
  const valuesOn = (axis: 'left' | 'right') => {
    const out: number[] = []
    const stacks = new Map<string, { pos: number[]; neg: number[] }>()
    for (const layer of layers.filter((l) => (l.axis ?? 'left') === axis)) {
      layer.values.forEach((v, i) => {
        if (v === null) return
        if (Array.isArray(v)) return out.push(v[0], v[1])
        if (!Number.isFinite(v)) return
        if (layer.stack) {
          const s = stacks.get(layer.stack) ?? { pos: [], neg: [] }
          stacks.set(layer.stack, s)
          if (v >= 0) s.pos[i] = (s.pos[i] ?? 0) + v
          else s.neg[i] = (s.neg[i] ?? 0) + v
        } else out.push(v)
      })
    }
    for (const s of stacks.values()) out.push(...s.pos.filter((v) => v !== undefined), ...s.neg.filter((v) => v !== undefined))
    return out
  }
  const leftLayers = props.layers.filter((l) => (l.axis ?? 'left') === 'left')
  const left = niceScale(valuesOn('left'), { integer: leftLayers.length > 0 && leftLayers.every((l) => l.format === 'integer') })
  const right = props.rightDomain ? { min: props.rightDomain[0], max: props.rightDomain[1], ticks: niceScale([props.rightDomain[0], props.rightDomain[1]]).ticks } : niceScale(valuesOn('right'))
  const valueRange: [number, number] = horizontal ? [margin.left, margin.left + plotW] : [margin.top + plotH, margin.top]
  const scaleL = linear([left.min, left.max], valueRange)
  const scaleR = linear([right.min, right.max], valueRange)
  const band = (horizontal ? plotH : plotW) / n
  const bandStart = (i: number) => (horizontal ? margin.top : margin.left) + i * band
  const center = (i: number) => bandStart(i) + band / 2

  const barLayers = layers.filter((l) => l.kind === 'bar' || l.kind === 'range')
  const groups = [...new Set(barLayers.map((l, j) => l.stack ?? `#${j}`))]
  const inner = props.touching ? band : band * 0.78
  const barWidth = inner / Math.max(groups.length, 1)
  const offsets = new Map<string, { pos: number[]; neg: number[] }>()

  const marks: ReactNode[] = []
  // What is highlighted is not conveyed by color alone: its value (and its note) is written next to the mark.
  const notes: ReactNode[] = []
  const solo = layers.length === 1
  const noteAt = (key: string, x: number, y: number, mark: Mark, text: string, anchor: 'middle' | 'start') => {
    const note = format.text(mark.rule.note)
    notes.push(<text key={key} className={`chart-highlight tone-${mark.tone}`} x={x} y={y} textAnchor={anchor}>{note ? `${text} · ${note}` : text}</text>)
  }
  const rect = (key: string, i: number, slot: number, from: number, to: number, scale: (v: number) => number, color: string, tip: string, layerIndex: number, mark?: Mark, text = '') => {
    const a = scale(from)
    const b = scale(to)
    const lo = Math.min(a, b)
    const len = Math.max(Math.abs(b - a), 0.5)
    const off = bandStart(i) + (band - inner) / 2 + slot * barWidth
    const geom = horizontal ? { x: lo, y: off, width: len, height: Math.max(barWidth - 1, 1) } : { x: off, y: lo, width: Math.max(barWidth - (props.touching ? 0 : 1), 1), height: len }
    if (mark) {
      if (horizontal) noteAt(`n${key}`, lo + len + 5, off + barWidth / 2 + 4, mark, text, 'start')
      else noteAt(`n${key}`, off + barWidth / 2, lo - 5, mark, text, 'middle')
    }
    const toned = mark ? TONES[mark.tone] : undefined
    marks.push(
      <rect key={key} {...geom} fill={toned && solo ? toned : color} stroke={toned && !solo ? toned : undefined} strokeWidth={toned && !solo ? 2.5 : undefined} data-highlight={mark?.tone} data-layer={layerIndex} data-index={i} {...selectable(props.onSelect ? () => props.onSelect!(i) : undefined)}>
        <title>{tip}</title>
      </rect>,
    )
  }

  layers.forEach((layer, j) => {
    const scale = (layer.axis ?? 'left') === 'right' ? scaleR : scaleL
    const tipOf = (i: number, v: number | null) => layer.tips?.[i] ?? `${categories[i]} · ${layer.name}: ${format.number(v, layer.format)}`
    if (layer.kind === 'bar' || layer.kind === 'range') {
      const group = layer.stack ?? `#${j}`
      const slot = layer.stack ? groups.indexOf(group) : groups.indexOf(group)
      layer.values.forEach((v, i) => {
        if (v === null) return
        const color = layer.colors?.[i] ?? layer.color
        if (Array.isArray(v)) return rect(`${j}-${i}`, i, slot, v[0], v[1], scale, color, tipOf(i, v[1] - v[0]), j)
        if (!Number.isFinite(v)) return
        if (layer.stack) {
          const o = offsets.get(group) ?? { pos: [], neg: [] }
          offsets.set(group, o)
          const side = v >= 0 ? o.pos : o.neg
          const base = side[i] ?? 0
          side[i] = base + v
          rect(`${j}-${i}`, i, slot, base, base + v, scale, color, tipOf(i, v), j, layer.marks?.[i], format.number(v, layer.format))
        } else rect(`${j}-${i}`, i, slot, 0, v, scale, color, tipOf(i, v), j, layer.marks?.[i], format.number(v, layer.format))
      })
    } else {
      const points: Array<[number, number, number, number?]> = []
      layer.values.forEach((v, i) => {
        if (v === null || Array.isArray(v) || !Number.isFinite(v)) return
        let base = 0
        if (layer.stack) {
          const o = offsets.get(layer.stack) ?? { pos: [], neg: [] }
          offsets.set(layer.stack, o)
          base = o.pos[i] ?? 0
          o.pos[i] = base + v
        }
        const c = center(i)
        const p = scale(base + v)
        points.push(horizontal ? [p, c, i] : [c, p, i])
        if (layer.kind === 'area') points[points.length - 1]!.push(scale(base))
      })
      if (points.length === 0) return
      const path = points.map(([x, y], k) => `${k === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
      if (layer.kind === 'area') {
        const back = [...points].reverse().map((p) => (horizontal ? `L${(p[3] ?? scale(0)).toFixed(1)},${p[1].toFixed(1)}` : `L${p[0].toFixed(1)},${(p[3] ?? scale(0)).toFixed(1)}`)).join(' ')
        marks.push(<path key={`a${j}`} d={`${path} ${back} Z`} fill={layer.color} fillOpacity={0.25} stroke="none" />)
      }
      marks.push(<path key={`l${j}`} d={path} fill="none" stroke={layer.color} strokeWidth={2} />)
      for (const [x, y, i] of points) {
        const v = layer.values[i] as number
        const mark = layer.marks?.[i]
        if (mark) noteAt(`n${j}-${i}`, x, y - 9, mark, format.number(v, layer.format), 'middle')
        marks.push(
          <circle key={`p${j}-${i}`} cx={x} cy={y} r={mark ? 6 : 3.5} fill={mark ? TONES[mark.tone] : layer.color} data-highlight={mark?.tone} data-layer={j} data-index={i} {...selectable(props.onSelect ? () => props.onSelect!(i) : undefined)}>
            <title>{tipOf(i, v)}</title>
          </circle>,
        )
      }
    }
  })

  const leftFormat = layers.find((l) => (l.axis ?? 'left') === 'left')?.format
  const rightFormat = props.rightFormat ?? layers.find((l) => l.axis === 'right')?.format
  const hasRight = layers.some((l) => l.axis === 'right')
  // The labels that fit without overlapping, based on the longest one (an ideogram takes almost twice the width of a letter).
  const widest = horizontal ? 0 : Math.max(0, ...props.categories.map((c) => [...short(c)].reduce((w, ch) => w + (ch > '\u2e7f' ? 11 : 6), 8)))
  const every = Math.max(1, horizontal ? Math.ceil(n / 18) : Math.ceil((n * widest) / plotW))
  return (
    <Canvas label={props.label} brush={props.brush?.({ x0: margin.left, y0: margin.top, x1: margin.left + plotW, y1: margin.top + plotH })}>
      <g className="chart-grid">
        {left.ticks.map((t) => {
          const p = scaleL(t)
          return horizontal ? (
            <g key={t}>
              <line x1={p} x2={p} y1={margin.top} y2={margin.top + plotH} />
              <text x={p} y={H - 8} textAnchor="middle">{format.number(t, leftFormat)}</text>
            </g>
          ) : (
            <g key={t}>
              <line x1={margin.left} x2={margin.left + plotW} y1={p} y2={p} />
              <text x={margin.left - 6} y={p + 4} textAnchor="end">{format.number(t, leftFormat)}</text>
            </g>
          )
        })}
        {hasRight && !horizontal
          ? right.ticks.map((t) => (
              <text key={`r${t}`} x={margin.left + plotW + 6} y={scaleR(t) + 4} textAnchor="start">
                {format.number(t, rightFormat)}
              </text>
            ))
          : null}
      </g>
      <g className="chart-axis">
        {categories.map((c, i) =>
          i % every !== 0 ? null : horizontal ? (
            <text key={i} x={margin.left - 6} y={center(i) + 4} textAnchor="end">{short(c, 16)}<title>{c}</title></text>
          ) : (
            <text key={i} x={center(i)} y={margin.top + plotH + 16} textAnchor="middle">{short(c)}<title>{c}</title></text>
          ),
        )}
      </g>
      {marks}
      {notes}
      {(props.rightRules ?? []).map((r) => (
        <line key={`rule${r}`} className="chart-rule" x1={margin.left} x2={margin.left + plotW} y1={scaleR(r)} y2={scaleR(r)} />
      ))}
    </Canvas>
  )
}

/** A color value between two extremes (heat map, calendar): a mix of the accent with the surface. */
export function heat(value: number | null, min: number, max: number): string {
  if (value === null || !Number.isFinite(value)) return 'var(--surface)'
  const t = max === min ? 1 : (value - min) / (max - min)
  return `color-mix(in srgb, var(--chart-1) ${Math.round(15 + 85 * t)}%, var(--surface))`
}
