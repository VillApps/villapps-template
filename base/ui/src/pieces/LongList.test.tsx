import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { LongList } from './LongList'

interface Item { id: number; text: string }
const make = (n: number): Item[] => Array.from({ length: n }, (_, id) => ({ id, text: `Row ${id}` }))

/** A render function that counts how many times each row was drawn. */
function counter() {
  const calls = new Map<number, number>()
  const renderRow = vi.fn((item: Item) => {
    calls.set(item.id, (calls.get(item.id) ?? 0) + 1)
    return <span>{item.text}</span>
  })
  return { calls, renderRow }
}

const rowKey = (item: Item) => item.id

// jsdom lays nothing out: the box is given a height of 400px and each row the height `rowHeight` says (40px unless a
// test changes it), and the box keeps the scroll position it is given.
let rowHeight: (index: number) => number = () => 40
beforeEach(() => {
  rowHeight = () => 40
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('long-list') ? 400 : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.dataset.row === undefined ? 0 : rowHeight(Number(this.dataset.row))
  })
})
afterEach(() => vi.restoreAllMocks())

function scrollTo(box: HTMLElement, top: number) {
  Object.defineProperty(box, 'scrollTop', { value: top, writable: true, configurable: true })
  fireEvent.scroll(box)
}

const shownRows = (box: HTMLElement) => new Set([...box.querySelectorAll('[data-row]')].map((el) => Number((el as HTMLElement).dataset.row)))

/**
 * Scrolls the box from the top to its end in steps of `step` px (smaller than the 400px box, so rows stay in view across
 * a step) and gives the rows that stayed drawn across a step and were drawn again anyway (it should be none). `calls`
 * counts the drawings per row id.
 */
function scrollToEnd(box: HTMLElement, step: number, calls: Map<number, number>) {
  const redrawn: number[] = []
  for (let top = step; top < 5000 * 100; top += step) {
    const before = shownRows(box)
    // Only the rows in view are counted before the step: copying all of `calls` each step made this loop quadratic.
    const counted = new Map([...before].map((row) => [row, calls.get(row)]))
    scrollTo(box, top)
    const after = shownRows(box)
    for (const row of before) if (after.has(row) && calls.get(row) !== counted.get(row)) redrawn.push(row)
    if (after.has(4999)) break
  }
  return redrawn
}

// Scrolling 5,000 rows end to end is some 1,700 drawings of the view: about 0.5 s on a fast computer and 6 s on a
// 4-core Linux one (measured 2026-12-14), close to vitest's 10 s default. This limit keeps a slow machine from failing.
const END_TO_END_MS = 30_000

describe('LongList', () => {
  it('with 5,000 rows it draws only those in view, and scrolling end to end never draws again a row that stays in view', () => {
    const { calls, renderRow } = counter()
    render(<LongList items={make(5000)} rowKey={rowKey} renderRow={renderRow} label="Rows" />)
    expect(renderRow.mock.calls.length).toBeLessThan(60)
    const box = screen.getByRole('list', { name: 'Rows' })
    expect(scrollToEnd(box, 300, calls)).toEqual([])
    expect(calls.size).toBe(5000)
    expect(screen.getByText('Row 4999')).toBeTruthy()
  }, END_TO_END_MS)

  it('rows of different heights: it reaches the end without drawing again a row that stays in view', () => {
    rowHeight = (index) => (index % 3 === 0 ? 80 : 40)
    const { calls, renderRow } = counter()
    render(<LongList items={make(5000)} rowKey={rowKey} renderRow={renderRow} label="Rows" />)
    expect(scrollToEnd(screen.getByRole('list', { name: 'Rows' }), 300, calls)).toEqual([])
    expect(calls.size).toBe(5000)
  }, END_TO_END_MS)

  it('every row says its place among all of them to whoever reads the screen aloud', () => {
    render(<LongList items={make(5000)} rowKey={rowKey} renderRow={(i) => i.text} label="Rows" />)
    const first = screen.getAllByRole('listitem')[0]!
    expect(first).toHaveAttribute('aria-setsize', '5000')
    expect(first).toHaveAttribute('aria-posinset', '1')
  })

  it('replacing one item in a new array draws again only that row', () => {
    const { calls, renderRow } = counter()
    const items = make(5000)
    const view = render(<LongList items={items} rowKey={rowKey} renderRow={renderRow} label="Rows" />)
    renderRow.mockClear()
    calls.clear()
    const next = items.slice()
    next[5] = { id: 5, text: 'Changed' }
    // A row out of view changes too: it is not drawn until it is seen.
    next[1234] = { id: 1234, text: 'Far' }
    view.rerender(<LongList items={next} rowKey={rowKey} renderRow={renderRow} label="Rows" />)
    expect(renderRow).toHaveBeenCalledTimes(1)
    expect(calls.get(5)).toBe(1)
    expect(screen.getByText('Changed')).toBeTruthy()
  })

  it('a new renderRow draws again only the rows in view, so a row that reads the view (a selection) shows it', () => {
    function View({ selected }: { selected: number }) {
      return <LongList items={items} rowKey={rowKey} renderRow={(item) => (item.id === selected ? `${item.text} ✓` : item.text)} label="Rows" />
    }
    const items = make(5000)
    const view = render(<View selected={-1} />)
    view.rerender(<View selected={3} />)
    expect(screen.getByText('Row 3 ✓')).toBeTruthy()
    expect(screen.getAllByRole('listitem').length).toBeLessThan(60)
  })

  it('a row whose place changes is drawn again; a new number of rows draws again only the rows in view', () => {
    const { renderRow } = counter()
    const items = make(5)
    const added = { id: 99, text: 'New' }
    const view = render(<LongList items={items} rowKey={rowKey} renderRow={renderRow} label="Rows" />)
    renderRow.mockClear()
    // Inserting at the front moves every row one place down: all of them have a new place.
    view.rerender(<LongList items={[added, ...items]} rowKey={rowKey} renderRow={renderRow} label="Rows" />)
    expect(renderRow).toHaveBeenCalledTimes(6)
    renderRow.mockClear()
    // Appending at the end of 5,000: every row says how many there are, so the rows in view are drawn again, no others.
    const many = make(5000)
    const big = render(<LongList items={many} rowKey={rowKey} renderRow={renderRow} label="Big" />)
    renderRow.mockClear()
    big.rerender(<LongList items={[...many, { id: 5000, text: 'Last' }]} rowKey={rowKey} renderRow={renderRow} label="Big" />)
    expect(renderRow.mock.calls.length).toBeGreaterThan(0)
    expect(renderRow.mock.calls.length).toBeLessThan(60)
  })

  it('jumping to the middle: a measure that changes where rows start does not move the row at the top of the view', () => {
    // The first rows are 40px and the ones further down 80px: measuring them changes the average a lot.
    rowHeight = (index) => (index < 1000 ? 40 : 80)
    render(<LongList items={make(5000)} rowKey={rowKey} renderRow={(i) => i.text} label="Rows" />)
    const box = screen.getByRole('list', { name: 'Rows' })
    scrollTo(box, 100_000)
    // With 40px rows measured so far, the row at 100,000px is row 2500; it is still the one at the top.
    const space = box.querySelector<HTMLElement>('.long-list-space')
    let y = parseFloat(space?.style.blockSize ?? '0')
    let top = -1
    for (const row of box.querySelectorAll<HTMLElement>('[data-row]')) {
      y += rowHeight(Number(row.dataset.row))
      if (y > box.scrollTop) {
        top = Number(row.dataset.row)
        break
      }
    }
    expect(top).toBe(2500)
  })

  it('is a list named by its label, with one item per row', () => {
    render(<LongList items={make(3)} rowKey={rowKey} renderRow={(i) => i.text} label="Customers" />)
    expect(screen.getByRole('list', { name: 'Customers' })).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('the scrolling box takes the keyboard: Tab reaches it', async () => {
    const user = userEvent.setup()
    render(<LongList items={make(10)} rowKey={rowKey} renderRow={(i) => i.text} label="Rows" />)
    const box = screen.getByRole('list', { name: 'Rows' })
    expect(box.tabIndex).toBe(0)
    await user.tab()
    expect(document.activeElement).toBe(box)
  })

  it('a control inside a row works with Enter and Space after the box', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    render(<LongList items={make(3)} rowKey={rowKey} renderRow={(i) => <button onClick={() => onOpen(i.id)}>{i.text}</button>} label="Rows" />)
    await user.tab()
    await user.tab()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(onOpen).toHaveBeenCalledTimes(2)
    expect(onOpen).toHaveBeenCalledWith(0)
  })

  it.each(['en', 'es', 'ar', 'hi', 'ru', 'zh-CN'])('renders inside the %s language, with the document direction', (language) => {
    render(
      <I18nProvider language={language} appLanguage={language}>
        <LongList items={make(3)} rowKey={rowKey} renderRow={(i) => i.text} label="Rows" />
      </I18nProvider>,
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(document.documentElement.dir).toBe(language === 'ar' ? 'rtl' : 'ltr')
  })

  it('works with dir="rtl"', () => {
    render(
      <div dir="rtl">
        <LongList items={make(3)} rowKey={rowKey} renderRow={(i) => i.text} label="Rows" />
      </div>,
    )
    expect(screen.getByRole('list', { name: 'Rows' }).closest('[dir="rtl"]')).not.toBeNull()
    expect(screen.getByText('Row 2')).toBeTruthy()
  })
})
