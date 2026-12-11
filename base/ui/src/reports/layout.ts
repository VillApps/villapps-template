import { prettyUnit } from './shapes'

// Pure chart geometry (scales, axis ticks, treemap, Sankey, calendar): numbers that the SVG only draws.

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The most axis ticks allowed: a hard cap, so no domain (however odd) leaves the loop endless. */
export const MAX_TICKS = 50

/** A domain that includes zero (bars and areas start at it) and round ticks that cover it; with `integer`, never finer than 1. */
export function niceScale(values: Array<number | null | undefined>, options: { zero?: boolean; count?: number; integer?: boolean } = {}): { min: number; max: number; ticks: number[] } {
  const finite = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  let lo = finite.length ? Math.min(...finite) : 0
  let hi = finite.length ? Math.max(...finite) : 1
  if (options.zero !== false) {
    lo = Math.min(lo, 0)
    hi = Math.max(hi, 0)
  }
  // Two values that differ only by floating-point noise (0.3 and 0.30000000000000004, or 9e18 and 9e18 + 2048) are
  // the same: a step below the resolution of their magnitude would not advance.
  if (!(hi - lo > Math.max(Math.abs(lo), Math.abs(hi)) * 1e-9)) {
    const v = (lo + hi) / 2
    lo = options.zero === false && v > 0 ? 0 : Math.min(v, 0)
    hi = v === 0 ? 1 : v > 0 ? v + Math.abs(v) : 0
    if (lo === hi) hi = lo + 1
  }
  // A count axis (`integer`) does not split the unit: with ticks every 0.5 it would be written "0, 1, 1, 2, 2, 3".
  const pretty = prettyUnit((hi - lo) / (options.count ?? 5)) || 1
  const step = options.integer ? Math.max(pretty, 1) : pretty
  const min = Math.floor(lo / step) * step
  const max = Math.ceil(hi / step) * step
  const count = Math.min(Math.round((max - min) / step), MAX_TICKS)
  const ticks: number[] = []
  for (let k = 0; k <= count; k += 1) ticks.push(Number((min + k * step).toPrecision(12)))
  return { min, max, ticks }
}

/** The angles of the slices of a pie (from the top, clockwise): they add up to the full turn. */
export function sliceAngles(values: number[]): Array<[number, number] | null> {
  const total = values.reduce((a, v) => a + (v > 0 ? v : 0), 0)
  let angle = -Math.PI / 2
  return values.map((v) => {
    if (!(v > 0) || total <= 0) return null
    const from = angle
    angle += (v / total) * Math.PI * 2
    return [from, angle]
  })
}

/** Linear scale from a domain to a pixel range. */
export function linear(domain: [number, number], range: [number, number]): (v: number) => number {
  const [d0, d1] = domain
  const [r0, r1] = range
  const span = d1 - d0 || 1
  return (v) => r0 + ((v - d0) / span) * (r1 - r0)
}

/** Squarified treemap: rectangles as square as possible, from largest to smallest, filling `rect`. */
export function squarify(values: number[], rect: Rect): Rect[] {
  const out: Rect[] = values.map(() => ({ x: rect.x, y: rect.y, w: 0, h: 0 }))
  const total = values.reduce((a, b) => a + Math.max(b, 0), 0)
  if (total <= 0) return out
  const scale = (rect.w * rect.h) / total
  const items = values.map((v, i) => ({ i, area: Math.max(v, 0) * scale })).filter((it) => it.area > 0)
  let free = { ...rect }
  let row: typeof items = []
  const worst = (r: typeof items, side: number) => {
    const sum = r.reduce((a, b) => a + b.area, 0)
    const max = Math.max(...r.map((x) => x.area))
    const min = Math.min(...r.map((x) => x.area))
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min))
  }
  const place = (r: typeof items) => {
    const sum = r.reduce((a, b) => a + b.area, 0)
    if (free.w >= free.h) {
      const w = sum / free.h
      let y = free.y
      for (const it of r) {
        const h = it.area / w
        out[it.i] = { x: free.x, y, w, h }
        y += h
      }
      free = { x: free.x + w, y: free.y, w: free.w - w, h: free.h }
    } else {
      const h = sum / free.w
      let x = free.x
      for (const it of r) {
        const w = it.area / h
        out[it.i] = { x, y: free.y, w, h }
        x += w
      }
      free = { x: free.x, y: free.y + h, w: free.w, h: free.h - h }
    }
  }
  for (const it of items) {
    const side = Math.min(free.w, free.h)
    if (row.length === 0 || worst([...row, it], side) <= worst(row, side)) row.push(it)
    else {
      place(row)
      row = [it]
    }
  }
  if (row.length) place(row)
  return out
}

/** Sankey: each node in the column of its layer, with height proportional to its value; each band with its thickness and its endpoints. */
export function sankeyLayout(
  nodes: Array<{ name: string; layer: number; value: number }>,
  links: Array<{ source: string; target: string; value: number }>,
  size: { width: number; height: number; nodeWidth: number; gap: number },
): { nodes: Map<string, Rect>; links: Array<{ source: string; target: string; value: number; sy: number; ty: number; width: number }> } {
  const layers = Math.max(1, ...nodes.map((n) => n.layer + 1))
  const columns: Array<typeof nodes> = Array.from({ length: layers }, () => [])
  for (const n of nodes) columns[n.layer]!.push(n)
  const k = Math.min(
    ...columns.filter((c) => c.length).map((c) => (size.height - size.gap * (c.length - 1)) / Math.max(c.reduce((a, n) => a + n.value, 0), 1e-9)),
  )
  const step = layers > 1 ? (size.width - size.nodeWidth) / (layers - 1) : 0
  const rects = new Map<string, Rect>()
  columns.forEach((column, layer) => {
    column.sort((a, b) => b.value - a.value)
    let y = 0
    for (const n of column) {
      const h = Math.max(n.value * k, 1)
      rects.set(n.name, { x: layer * step, y, w: size.nodeWidth, h })
      y += h + size.gap
    }
  })
  const outOffset = new Map<string, number>()
  const inOffset = new Map<string, number>()
  const placed = [...links]
    .sort((a, b) => (rects.get(a.target)!.y - rects.get(b.target)!.y) || (rects.get(a.source)!.y - rects.get(b.source)!.y))
    .map((l) => {
      const width = Math.max(l.value * k, 0.5)
      const s = rects.get(l.source)!
      const t = rects.get(l.target)!
      const so = outOffset.get(l.source) ?? 0
      const to = inOffset.get(l.target) ?? 0
      outOffset.set(l.source, so + width)
      inOffset.set(l.target, to + width)
      return { ...l, sy: s.y + so + width / 2, ty: t.y + to + width / 2, width }
    })
  return { nodes: rects, links: placed }
}

/** The days of a year on their grid: column = week (from the first day of the week), row = day of the week. */
export function yearGrid(year: number, firstDay = 1): Array<{ day: string; week: number; weekday: number; month: number }> {
  const out: Array<{ day: string; week: number; weekday: number; month: number }> = []
  const start = Date.UTC(year, 0, 1)
  const offset = (new Date(start).getUTCDay() - firstDay + 7) % 7
  for (let t = start, i = 0; new Date(t).getUTCFullYear() === year; t += 86_400_000, i += 1) {
    const d = new Date(t)
    out.push({
      day: d.toISOString().slice(0, 10),
      week: Math.floor((i + offset) / 7),
      weekday: (d.getUTCDay() - firstDay + 7) % 7,
      month: d.getUTCMonth(),
    })
  }
  return out
}

/** A report's default grid: one chart takes the full width; several go two per row. */
export function defaultLayout(n: number): number[][] {
  if (n <= 1) return n === 1 ? [[0]] : []
  const out: number[][] = []
  for (let i = 0; i < n; i += 2) out.push(i + 1 < n ? [i, i + 1] : [i])
  return out
}

/**
 * What is wrong in a grid declared for `n` charts, or `null`: each index is an integer and exists, none is repeated
 * and no chart is left out (a declared chart that is not visible would be hidden data).
 */
export function layoutProblem(layout: unknown, n: number): { rule: 'invalid_option' | 'layout_missing'; detail: string } | null {
  const bad = (detail: string) => ({ rule: 'invalid_option' as const, detail })
  if (!Array.isArray(layout) || layout.some((row) => !Array.isArray(row) || row.length === 0)) return bad(`layout: ${JSON.stringify(layout)}`)
  const seen = new Set<number>()
  for (const index of layout.flat() as unknown[]) {
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= n) return bad(`layout: ${JSON.stringify(index)} (0–${n - 1})`)
    if (seen.has(index)) return bad(`layout: ${index} ×2`)
    seen.add(index)
  }
  const left = Array.from({ length: n }, (_, i) => i).filter((i) => !seen.has(i))
  return left.length ? { rule: 'layout_missing', detail: left.join(', ') } : null
}
