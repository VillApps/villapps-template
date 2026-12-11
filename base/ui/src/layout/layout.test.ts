import { describe, expect, it } from 'vitest'
import type { LayoutBlock, PlacedBlock } from '../../../sdk'
import { cellsOf, heightInPx, moveBlock, resizeBlock, seedForm, seedList, setHidden, stackOrder, stepBlock, stretchBlock, whyNotHide, withVisible } from './layout'

const block = (name: string, min_height = 2, can_hide = true): LayoutBlock => ({ block: name, min_height, can_hide })
const box = (name: string, x: number, y: number, width: number, height = 2, hidden = false): PlacedBlock => ({ block: name, x, y, width, height, hidden })
const at = (blocks: PlacedBlock[]) => Object.fromEntries(blocks.map((b) => [b.block, [b.x, b.y, b.width, b.height]]))
const overlaps = (blocks: PlacedBlock[]) =>
  blocks.some((a, i) => blocks.slice(i + 1).some((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height))

describe('which arrangement it starts with', () => {
  const blocks = [block('a'), block('b'), block('c'), block('d'), block('e'), block('place', 11), block('detail.app.lines', 6)]
  it('simple fields go four at a time, wide ones take a full row and details go below', () => {
    expect(at(seedForm(blocks, (f) => f === 'place', 'below'))).toEqual({
      a: [0, 0, 3, 2], b: [3, 0, 3, 2], c: [6, 0, 3, 2], d: [9, 0, 3, 2], e: [0, 2, 3, 2], place: [0, 4, 12, 11], 'detail.app.lines': [0, 15, 12, 6],
    })
  })
  it('with the details on one side, the fields take the other half', () => {
    const right = at(seedForm(blocks, (f) => f === 'place', 'right'))
    expect(right['detail.app.lines']).toEqual([6, 0, 6, 6])
    expect(right.c).toEqual([0, 2, 3, 2])
    expect(right.place).toEqual([0, 6, 6, 11])
    const left = at(seedForm(blocks, () => false, 'left'))
    expect(left['detail.app.lines']).toEqual([0, 0, 6, 6])
    expect(left.a).toEqual([6, 0, 3, 2])
  })
  it('in the list, the table on top and the panel at the bottom', () => {
    expect(at(seedList([block('table', 4, false), block('panel', 2)]))).toEqual({ table: [0, 0, 12, 8], panel: [0, 8, 12, 4] })
  })
})

describe('moving and stretching', () => {
  const row = [box('a', 0, 0, 3), box('b', 3, 0, 3), box('c', 0, 2, 6)]

  it('a block moved to an occupied column pushes whoever was there, and when it leaves it comes back', () => {
    expect(at(moveBlock('form', row, 'a', 1, 0))).toEqual({ a: [1, 0, 3, 2], b: [3, 2, 3, 2], c: [0, 4, 6, 2] })
    expect(at(moveBlock('form', row, 'a', 9, 0))).toMatchObject({ a: [9, 0, 3, 2], b: [3, 0, 3, 2] })
  })
  it('it does not leave the grid on any side', () => {
    expect(at(moveBlock('form', row, 'a', 40, -5)).a).toEqual([9, 0, 3, 2])
    expect(at(resizeBlock('form', row, 'b', 40, 2, 2)).b).toEqual([3, 0, 9, 2])
    expect(at(resizeBlock('form', row, 'b', 0, 99, 2)).b).toEqual([3, 0, 1, 40])
  })
  it('it does not go below its minimum height', () => {
    expect(at(resizeBlock('form', [box('place', 0, 0, 12, 11)], 'place', 12, 3, 11)).place).toEqual([0, 0, 12, 11])
  })
  it('stretched downward, what is below goes down; without empty rows', () => {
    const out = resizeBlock('form', row, 'a', 3, 5, 2)
    expect(at(out)).toEqual({ a: [0, 0, 3, 5], b: [3, 0, 3, 2], c: [0, 5, 6, 2] })
    expect(at(resizeBlock('form', out, 'a', 3, 2, 2))).toEqual(at(row))
  })
  it('a keyboard step down passes to the other side of the block below, and up it comes back', () => {
    const column = [box('a', 0, 0, 12), box('tall', 0, 2, 12, 6), box('z', 0, 8, 12)]
    const down = stepBlock('form', column, 'a', 'down')
    expect(at(down)).toEqual({ tall: [0, 0, 12, 6], a: [0, 6, 12, 2], z: [0, 8, 12, 2] })
    expect(at(stepBlock('form', down, 'a', 'up'))).toEqual(at(column))
    expect(at(stepBlock('form', column, 'z', 'down'))).toEqual(at(column))
    expect(at(stepBlock('form', column, 'a', 'up'))).toEqual(at(column))
  })
  it('a step to one side moves one column and, at the edge, nothing', () => {
    expect(at(stepBlock('form', [box('a', 8, 0, 3)], 'a', 'end')).a).toEqual([9, 0, 3, 2])
    expect(at(stepBlock('form', [box('a', 9, 0, 3)], 'a', 'end')).a).toEqual([9, 0, 3, 2])
    expect(at(stepBlock('form', [box('a', 9, 0, 3)], 'a', 'start')).a).toEqual([8, 0, 3, 2])
  })
  it('a step when stretching changes one column or one row', () => {
    const one = [box('a', 0, 0, 3)]
    expect(at(stretchBlock('form', one, 'a', 'end', 2)).a).toEqual([0, 0, 4, 2])
    expect(at(stretchBlock('form', one, 'a', 'down', 2)).a).toEqual([0, 0, 3, 3])
    expect(at(stretchBlock('form', one, 'a', 'up', 2)).a).toEqual([0, 0, 3, 2])
    expect(at(stretchBlock('form', [box('a', 0, 0, 1)], 'a', 'start', 2)).a).toEqual([0, 0, 1, 2])
  })
  it('what would go beyond the last row the engine admits is not done', () => {
    const full = [box('a', 0, 0, 12, 40), ...Array.from({ length: 9 }, (_, i) => box(`f${i}`, 0, 40 + i * 40, 12, 40)), box('last', 0, 399, 12, 2)]
    const tall = [...full.slice(0, 10), box('mid', 0, 390, 12, 9), box('last', 0, 399, 12, 2)]
    expect(at(resizeBlock('form', tall, 'mid', 12, 10, 2))).toEqual(at(tall))
  })
  it('many consecutive moves never overlap two blocks', () => {
    let blocks = seedForm(Array.from({ length: 20 }, (_, i) => block(`f${i}`, 2 + (i % 4))), (f) => f.endsWith('7'), 'below')
    for (let i = 0; i < 300; i++) {
      const name = `f${(i * 7) % 20}`
      blocks = i % 3 === 0 ? resizeBlock('form', blocks, name, 1 + (i % 12), 2 + (i % 5), 2) : moveBlock('form', blocks, name, (i * 5) % 12, (i * 11) % 30)
      expect(overlaps(blocks)).toBe(false)
      expect(blocks.every((b) => b.x >= 0 && b.x + b.width <= 12 && b.y >= 0)).toBe(true)
    }
    expect(blocks).toHaveLength(20)
  })
})

describe('hiding and stacking', () => {
  it('says why a block is not hidden: required, the table or the only visible one', () => {
    const blocks = [box('a', 0, 0, 3), box('b', 3, 0, 3, 2, true)]
    expect(whyNotHide(blocks, block('a'))).toBe('last')
    expect(whyNotHide(setHidden(blocks, 'b', false), block('a'))).toBeNull()
    expect(whyNotHide(blocks, block('a', 2, false))).toBe('required')
    expect(whyNotHide(blocks, block('table', 4, false))).toBe('table')
  })
  it('it stacks top to bottom and left to right, details at the end and without the hidden ones', () => {
    const blocks = [box('b', 6, 0, 6), box('a', 0, 0, 6), box('detail.app.lines', 0, 1, 6, 6), box('c', 6, 2, 6), box('gone', 0, 9, 6, 2, true)]
    expect(stackOrder(blocks).map((b) => b.block)).toEqual(['a', 'b', 'c', 'detail.app.lines'])
    expect(stackOrder(withVisible(blocks, new Set(['gone']))).map((b) => b.block)).toContain('gone')
  })
  it('the pixels of a drag are cells, and right to left they go the other way', () => {
    expect(cellsOf('form', 101, 76, 1188, false)).toEqual({ columns: 1, rows: 2 })
    expect(cellsOf('form', 101, 0, 1188, true)).toEqual({ columns: -1, rows: 0 })
    expect(cellsOf('list', 0, 64, 1188, false)).toEqual({ columns: 0, rows: 1 })
    expect(heightInPx('form', 2)).toBe(64)
  })
})
