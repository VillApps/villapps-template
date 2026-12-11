import type { LayoutBlock, LayoutPart, PlacedBlock } from '../../../sdk'

// The layout's calculations: which arrangement it starts with, how a block moves, stretches, hides and stacks. No React
// and no network. What is painted is resolved by the engine (`getLayout`); it checks the rules again on save.

export const COLUMNS = 12
export const MAX_HEIGHT = 40
/** The gap between columns and between rows, and the height of a row in each part, in px. The styles use the same ones. */
export const GAP = 12
export const ROW_HEIGHT: Record<LayoutPart, number> = { form: 26, list: 52 }
const MAX_Y: Record<LayoutPart, number> = { form: 399, list: 199 }
/** With less width than this (px), the blocks stack in one column. */
export const STACK_WIDTH = 720

const DETAIL = 'detail.'
export const detailBlock = (screen: string): string => `${DETAIL}${screen}`
export const isDetailBlock = (block: string): boolean => block.startsWith(DETAIL)

/** Does the block measure exactly its height and scroll its content inside? A field does not: its row grows with it. */
export const isFixedHeight = (part: LayoutPart, block: string): boolean => part === 'list' || isDetailBlock(block)

/** The height in px of a block of that many rows. */
export const heightInPx = (part: LayoutPart, rows: number): number => rows * (ROW_HEIGHT[part] + GAP) - GAP

// — what it starts with —

/** The types that take the full row in the default arrangement. */
const WIDE_TYPES = new Set(['relation', 'multi_relation', 'location', 'file', 'photo', 'video', 'audio', 'scan'])
export const isWideType = (base: string): boolean => WIDE_TYPES.has(base)
const SIMPLE_WIDTH = 3

/** The record sheet arrangement that someone who has never arranged it starts with. */
export function seedForm(blocks: LayoutBlock[], isWide: (field: string) => boolean, position: 'below' | 'right' | 'left'): PlacedBlock[] {
  const details = blocks.filter((b) => isDetailBlock(b.block))
  const beside = details.length > 0 && position !== 'below'
  const area = beside ? COLUMNS / 2 : COLUMNS
  const start = beside && position === 'left' ? COLUMNS / 2 : 0
  const out: PlacedBlock[] = []
  let x = 0
  let y = 0
  let row = 0
  for (const b of blocks) {
    if (isDetailBlock(b.block)) continue
    const width = isWide(b.block) ? area : SIMPLE_WIDTH
    if (x > 0 && x + width > area) {
      y += row
      x = 0
      row = 0
    }
    out.push({ block: b.block, x: start + x, y, width, height: b.min_height, hidden: false })
    x += width
    row = Math.max(row, b.min_height)
  }
  let detailY = beside ? 0 : y + row
  for (const b of details) {
    out.push({ block: b.block, x: beside && position === 'right' ? COLUMNS / 2 : 0, y: detailY, width: area, height: b.min_height, hidden: false })
    detailY += b.min_height
  }
  return out
}

/** The list's: the table on top and the panel at the bottom. */
export function seedList(blocks: LayoutBlock[]): PlacedBlock[] {
  const heights: Record<string, number> = { table: 8, panel: 4 }
  let y = 0
  return blocks.map((b) => {
    const height = Math.max(heights[b.block] ?? 0, b.min_height)
    const placed = { block: b.block, x: 0, y, width: COLUMNS, height, hidden: false }
    y += height
    return placed
  })
}

// — what is seen —

const readingOrder = (a: PlacedBlock, b: PlacedBlock) => a.y - b.y || a.x - b.x

/** The visible blocks in the order they are read and stacked: the fields and then the details. */
export function stackOrder(blocks: readonly PlacedBlock[]): PlacedBlock[] {
  const shown = blocks.filter((b) => !b.hidden)
  return [...shown.filter((b) => !isDetailBlock(b.block)).sort(readingOrder), ...shown.filter((b) => isDetailBlock(b.block)).sort(readingOrder)]
}

/** The same layout with these blocks visible even if they are hidden; their box was already reserved. */
export function withVisible(blocks: readonly PlacedBlock[], names: ReadonlySet<string>): PlacedBlock[] {
  return blocks.map((b) => (b.hidden && names.has(b.block) ? { ...b, hidden: false } : b))
}

// — arranging —

const overlapColumns = (a: PlacedBlock, b: PlacedBlock) => a.x < b.x + b.width && b.x < a.x + a.width
const centre = (b: PlacedBlock) => b.y + b.height / 2
const sameBoxes = (a: readonly PlacedBlock[], b: readonly PlacedBlock[]) =>
  a.every((one, i) => one.x === b[i]!.x && one.y === b[i]!.y && one.width === b[i]!.width && one.height === b[i]!.height)

/**
 * Everything in its place after moving or stretching `moved`: in each column the blocks go in the order of their centers, without
 * overlapping and without empty rows. In a tie, `moved` goes first; if it moves down, after. A stretched one keeps its turn:
 * the center it had before.
 */
function settle(blocks: readonly PlacedBlock[], before: PlacedBlock, moved: PlacedBlock): PlacedBlock[] {
  const tie = moved.y > before.y ? 1 : -1
  const stretched = moved.x === before.x && moved.y === before.y
  const middle = (b: PlacedBlock) => centre(b === moved && stretched ? before : b)
  const order = blocks
    .map((b) => (b.block === moved.block ? moved : b))
    .sort((a, b) => middle(a) - middle(b) || (a === moved ? tie : b === moved ? -tie : 0) || readingOrder(a, b))
  const placed = new Map<string, PlacedBlock>()
  for (const b of order) {
    let y = 0
    for (const p of placed.values()) if (overlapColumns(p, b)) y = Math.max(y, p.y + p.height)
    placed.set(b.block, { ...b, y })
  }
  return blocks.map((b) => placed.get(b.block)!)
}

function change(part: LayoutPart, blocks: readonly PlacedBlock[], name: string, next: (b: PlacedBlock) => PlacedBlock): PlacedBlock[] {
  const before = blocks.find((b) => b.block === name)
  if (!before) return [...blocks]
  const moved = next(before)
  if (moved.x === before.x && moved.y === before.y && moved.width === before.width && moved.height === before.height) return [...blocks]
  const out = settle(blocks, before, moved)
  return out.some((b) => b.y > MAX_Y[part]) ? [...blocks] : out
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

/** Moves a block to that column and row; the others make room for it. */
export function moveBlock(part: LayoutPart, blocks: readonly PlacedBlock[], name: string, x: number, y: number): PlacedBlock[] {
  return change(part, blocks, name, (b) => ({ ...b, x: clamp(x, 0, COLUMNS - b.width), y: Math.max(y, 0) }))
}

/** Stretches a block, without leaving the grid or going below its minimum height. */
export function resizeBlock(part: LayoutPart, blocks: readonly PlacedBlock[], name: string, width: number, height: number, minHeight: number): PlacedBlock[] {
  return change(part, blocks, name, (b) => ({ ...b, width: clamp(width, 1, COLUMNS - b.x), height: clamp(height, minHeight, MAX_HEIGHT) }))
}

export type Step = 'start' | 'end' | 'up' | 'down'

/** A keyboard step: one column to one side, or moving past the block above or below. */
export function stepBlock(part: LayoutPart, blocks: readonly PlacedBlock[], name: string, step: Step): PlacedBlock[] {
  const b = blocks.find((one) => one.block === name)
  if (!b) return [...blocks]
  if (step === 'start' || step === 'end') return moveBlock(part, blocks, name, b.x + (step === 'end' ? 1 : -1), b.y)
  const bottom = blocks.reduce((m, one) => Math.max(m, one.y + one.height), 0)
  for (let y = b.y + (step === 'down' ? 1 : -1); y >= 0 && y <= bottom; y += step === 'down' ? 1 : -1) {
    const next = moveBlock(part, blocks, name, b.x, y)
    const at = next.find((one) => one.block === name)!.y
    if (step === 'down' ? at > b.y : at < b.y) return next
  }
  return [...blocks]
}

/** A keyboard step when stretching: one column or one row more or less. */
export function stretchBlock(part: LayoutPart, blocks: readonly PlacedBlock[], name: string, step: Step, minHeight: number): PlacedBlock[] {
  const b = blocks.find((one) => one.block === name)
  if (!b) return [...blocks]
  const width = b.width + (step === 'end' ? 1 : step === 'start' ? -1 : 0)
  const height = b.height + (step === 'down' ? 1 : step === 'up' ? -1 : 0)
  return resizeBlock(part, blocks, name, width, height, minHeight)
}

/** Why a block cannot be hidden now; `null` if it can. */
export function whyNotHide(blocks: readonly PlacedBlock[], block: LayoutBlock): 'required' | 'table' | 'last' | null {
  if (!block.can_hide) return block.block === 'table' ? 'table' : 'required'
  return blocks.every((b) => b.hidden || b.block === block.block) ? 'last' : null
}

export function setHidden(blocks: readonly PlacedBlock[], name: string, hidden: boolean): PlacedBlock[] {
  return blocks.map((b) => (b.block === name ? { ...b, hidden } : b))
}

/** How many columns and rows that many drag pixels are on a grid of that width; right to left, the reverse. */
export function cellsOf(part: LayoutPart, dx: number, dy: number, gridWidth: number, rtl: boolean): { columns: number; rows: number } {
  const column = (gridWidth + GAP) / COLUMNS
  return { columns: Math.round((rtl ? -dx : dx) / column) + 0, rows: Math.round(dy / (ROW_HEIGHT[part] + GAP)) + 0 }
}
