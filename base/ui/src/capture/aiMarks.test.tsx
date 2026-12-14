import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { BASE_MARK, FIRST_RECORD_MARK, NEW_RECORD_MARK } from './aiMarks'

const marked = (mark: string) => document.querySelectorAll(`[${BASE_MARK}="${mark}"]`)

describe('capture · the marks the engine presses when it tests the app', () => {
  it('the first row of the list and the new record control carry their mark, once each', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Buy milk', status: 'open', pinned: false })
    fake.insert('notes', { title: 'Write report', status: 'done', pinned: true })
    renderApp(fake)
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3))
    expect(marked(FIRST_RECORD_MARK)).toHaveLength(1)
    await waitFor(() => expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Write report'))
    const first = within(table).getAllByRole('row')[1]!
    expect(first.contains(marked(FIRST_RECORD_MARK)[0]!)).toBe(true)
    expect(marked(FIRST_RECORD_MARK)[0]).toHaveClass('row-open')
    expect(marked(NEW_RECORD_MARK)).toHaveLength(1)
    expect(marked(NEW_RECORD_MARK)[0]).toHaveClass('primary')
  })

  it('the marks do not rename the controls and are never inside app code', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Buy milk', status: 'open', pinned: false })
    renderApp(fake)
    await screen.findByRole('table')
    await waitFor(() => expect(marked(FIRST_RECORD_MARK)).toHaveLength(1))
    for (const mark of [FIRST_RECORD_MARK, NEW_RECORD_MARK]) {
      const el = marked(mark)[0]!
      expect(el.hasAttribute('data-ai-name')).toBe(false)
      expect(el.closest('[data-own-view]')).toBeNull()
    }
    expect(marked(NEW_RECORD_MARK)[0]).toHaveAccessibleName(/./)
    expect(document.querySelector('[data-ai-name^="villapps-base"]')).toBeNull()
  })

  it('pressing them opens the record and the new form without writing anything', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Buy milk', status: 'open', pinned: false })
    renderApp(fake)
    await screen.findByRole('table')
    await waitFor(() => expect(marked(FIRST_RECORD_MARK)).toHaveLength(1))
    const user = userEvent.setup()
    await user.click(marked(FIRST_RECORD_MARK)[0] as HTMLElement)
    expect(await screen.findByRole('complementary')).toBeInTheDocument()
    await user.click(marked(NEW_RECORD_MARK)[0] as HTMLElement)
    await waitFor(() => expect(screen.getByRole('complementary')).toBeInTheDocument())
    const writes = fake.requests.filter((r) => r.method !== 'GET')
    expect(writes.map((r) => `${r.method} ${r.path}`)).toEqual([])
  })

  it('an empty list has no first row to mark', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    await screen.findByRole('table')
    expect(marked(FIRST_RECORD_MARK)).toHaveLength(0)
    expect(marked(NEW_RECORD_MARK)).toHaveLength(1)
  })
})
