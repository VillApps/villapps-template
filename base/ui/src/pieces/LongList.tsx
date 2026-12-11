import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type Key, type ReactNode } from 'react'
import type { LongListProps } from './types'
import './longlist.css'

// How it stays smooth with thousands of rows (internal: no app depends on it):
// - Only the rows in view, plus a margin above and below, are in the page. The rows out of view are an empty space of
//   the height they will have (an empty item before and after: WebKit leaves out the end padding of a box that
//   scrolls), so the scroll bar and the position are those of the whole list.
// - Rows can have different heights (a text that wraps): each drawn row is measured, and the rows not yet seen take
//   the average of the measured ones. When a measure changes where rows start, the row at the top of the view is kept
//   where it was (the scroll position follows it), so what is in view does not jump.
// - Measured with the headless probe (2026-12-10): with every row in the page and `content-visibility: auto`,
//   WebKit left frames of 200 to 370 ms when scrolling 5,000 rows end to end; Chromium did not.
// - A row is drawn again only when its item changes (by reference), its place or the number of rows does, or the view
//   gives a new `renderRow` (it may read something else of the view: a selection, a word to highlight). Scrolling alone
//   draws only the rows that come into view.

const MARGIN_ROWS = 10
const FIRST_ROWS = 40
const GUESS = 40

interface RowProps<T> {
  item: T
  index: number
  total: number
  render: (item: T, index: number) => ReactNode
}

const Row = memo(
  function Row<T>({ item, index, total, render }: RowProps<T>) {
    return (
      <li data-row={index} aria-setsize={total} aria-posinset={index + 1}>
        {render(item, index)}
      </li>
    )
  },
  (a, b) => a.item === b.item && a.index === b.index && a.total === b.total && a.render === b.render,
) as <T>(props: RowProps<T> & { key?: Key }) => ReactNode

/** The first index whose start is past `y` (binary search over the starts of the rows), minus one. */
function rowAt(starts: Float64Array, y: number): number {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (starts[middle]! <= y) low = middle
    else high = middle - 1
  }
  return low
}

/** A list of many rows that scrolls in its own box (it takes the keyboard: Tab to it, then arrows / Page Down). */
export function LongList<T>({ items, rowKey, renderRow, label }: LongListProps<T>) {
  const keyOf = useRef(rowKey)
  keyOf.current = rowKey
  const box = useRef<HTMLUListElement>(null)
  // Measured heights, by row key: they follow a row when rows are added or moved.
  const heights = useRef(new Map<Key, number>())
  const [view, setView] = useState({ top: 0, height: 0, width: 0 })
  // The row at the top of the view and how far into it the view starts, while a measure moves where rows start.
  const anchor = useRef<{ index: number; into: number } | null>(null)
  const [measured, setMeasured] = useState(0)

  const keys = useMemo(() => {
    const out = items.map((item, index) => keyOf.current(item, index))
    // Heights of rows that are no longer in the list do not count in the average.
    const present = new Set<Key>(out)
    for (const key of heights.current.keys()) if (!present.has(key)) heights.current.delete(key)
    return out
  }, [items])
  const starts = useMemo(() => {
    let sum = 0
    for (const h of heights.current.values()) sum += h
    const guess = heights.current.size > 0 ? sum / heights.current.size : GUESS
    const out = new Float64Array(keys.length + 1)
    for (let i = 0; i < keys.length; i++) out[i + 1] = out[i]! + (heights.current.get(keys[i]!) ?? guess)
    return out
    // `measured` changes when a height does.
  }, [keys, measured])

  const total = items.length
  let first = 0
  let last = Math.min(total, FIRST_ROWS)
  if (view.height > 0) {
    first = Math.max(0, rowAt(starts, view.top) - MARGIN_ROWS)
    last = Math.min(total, rowAt(starts, view.top + view.height) + 1 + MARGIN_ROWS)
  }

  const read = useCallback(() => {
    const el = box.current
    if (!el) return
    setView((now) =>
      now.top === el.scrollTop && now.height === el.clientHeight && now.width === el.clientWidth
        ? now
        : { top: el.scrollTop, height: el.clientHeight, width: el.clientWidth },
    )
  }, [])

  // The box's own height: when it is laid out and whenever it changes.
  useLayoutEffect(() => {
    read()
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [read])

  // With the new starts, the row that was at the top of the view stays there. It runs before the measure below, which
  // may set a new anchor from the position this one leaves.
  useLayoutEffect(() => {
    const el = box.current
    const kept = anchor.current
    anchor.current = null
    if (!el || !kept || kept.index >= starts.length - 1) return
    const top = starts[kept.index]! + kept.into
    if (Math.abs(el.scrollTop - top) < 0.5) return
    el.scrollTop = top
    // Draw for the new position now, not when the scroll event arrives.
    read()
  }, [starts, read])

  // Measure the rows just drawn (also after the box changed width, when they may wrap differently).
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    let changed = false
    for (const child of el.children) {
      const index = Number((child as HTMLElement).dataset.row)
      const key = keys[index]
      if (key === undefined) continue
      const height = (child as HTMLElement).offsetHeight
      if (height <= 0) continue
      const before = heights.current.get(key)
      if (before !== undefined && Math.abs(before - height) < 0.5) continue
      heights.current.set(key, height)
      changed = true
    }
    if (!changed) return
    const top = rowAt(starts, el.scrollTop)
    anchor.current = { index: top, into: el.scrollTop - starts[top]! }
    setMeasured((n) => n + 1)
  })

  const rows: ReactNode[] = []
  for (let index = first; index < last; index++) {
    rows.push(<Row key={keys[index]} item={items[index]!} index={index} total={total} render={renderRow} />)
  }
  return (
    <ul
      ref={box}
      className="long-list"
      // An explicit role: Safari leaves out the list role of a list drawn without bullets.
      role="list"
      aria-label={label}
      tabIndex={0}
      onScroll={read}
    >
      {first > 0 ? <li className="long-list-space" aria-hidden="true" style={{ blockSize: starts[first] }} /> : null}
      {rows}
      {last < total ? <li className="long-list-space" aria-hidden="true" style={{ blockSize: starts[total]! - starts[last]! }} /> : null}
    </ul>
  )
}
