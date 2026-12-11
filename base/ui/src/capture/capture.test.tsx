import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { buildWriteValues, initialValues, isEmpty, mapErrors, toWriteValue } from './values'
import { toFilter } from './filters'
import { EngineError, type FieldRule } from '../../../sdk'
import { NOTE_FIELDS } from '../../../testing/fixtures'

function seed(fake: FakeEngine) {
  fake.insert('tags', { name: 'urgent' })
  fake.insert('tags', { name: 'later' })
  fake.insert('notes', { title: 'Buy milk', status: 'open', priority: 2, cost: '10.50', pinned: false, due: '2026-12-01' })
  fake.insert('notes', { title: 'Write report', status: 'done', priority: 5, cost: '4.25', pinned: true, tags: [1, 2] })
  fake.insert('notes', { title: 'Call Ana', status: 'open', cost: '0.25', pinned: false, parent: 1 })
}

describe('capture · declared list', () => {
  it('shows the declared columns, the order, the totals and the count', async () => {
    const fake = new FakeEngine()
    seed(fake)
    renderApp(fake)
    expect(await screen.findByText('3 records')).toBeInTheDocument()
    const table = screen.getByRole('table')
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[▲▼]/g, '').trim())
    expect(headers).toEqual(['No.', 'Title', 'Status', 'Priority', 'Cost', 'Due date', 'Pinned', 'Parent', 'Tags'])
    // Declared order: id descending.
    const rowsNow = () => within(table).getAllByRole('row').slice(1)
    await waitFor(() => expect(rowsNow()[0]).toHaveTextContent('Call Ana'))
    const rows = rowsNow()
    expect(rows[2]).toHaveTextContent('Buy milk')
    expect(screen.getByLabelText('Totals')).toHaveTextContent('Cost')
    expect(screen.getByLabelText('Totals')).toHaveTextContent('15.00')
    // Each type draws its cell: relation with its label, boolean in words, joined tags.
    expect(within(rows[0]!).getByText('Buy milk', { selector: '.cell-text' })).toBeInTheDocument()
    expect(within(rows[1]!).getByText('urgent, later')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Yes')).toBeInTheDocument()
  })

  it('sorts on clicking the header, and searches (also by #number)', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('3 records')
    await user.click(screen.getByRole('button', { name: /^Title/ }))
    await waitFor(() => expect(fake.requests.at(-1)!.query.get('order')).toBe('title'))
    const first = () => within(screen.getByRole('table')).getAllByRole('row')[1]!
    await waitFor(() => expect(first()).toHaveTextContent('Buy milk'))
    await user.click(screen.getByRole('button', { name: /^Title/ }))
    await waitFor(() => expect(first()).toHaveTextContent('Write report'))

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'ana')
    await screen.findByText('1 record')
    await waitFor(() => expect(first()).toHaveTextContent('Call Ana'))

    await user.clear(screen.getByRole('searchbox', { name: 'Search' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), '#2')
    await screen.findByText('1 record')
    await waitFor(() => expect(first()).toHaveTextContent('Write report'))
  })

  it('filters by a field with the operator that belongs to its type', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('3 records')
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    await user.selectOptions(screen.getByLabelText('Field'), 'Status')
    expect(within(screen.getByLabelText('Condition')).getAllByRole('option').map((o) => o.textContent)).toEqual(['is', 'is not', 'is empty', 'is not empty'])
    await user.selectOptions(screen.getByLabelText('Value'), 'done')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await screen.findByText('1 record')
    expect(JSON.parse(fake.requests.at(-1)!.query.get('filter')!)).toEqual([{ field: 'status', op: 'eq', value: 'done' }])
    await user.click(screen.getByRole('button', { name: 'Remove filter' }))
    await screen.findByText('3 records')
  })

  it('paginates with the engine cursor', async () => {
    const fake = new FakeEngine()
    for (let i = 1; i <= 30; i++) fake.insert('notes', { title: `Note ${i}`, status: 'open' })
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('30 records')
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(26)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(6))
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(26))
  })
})

describe('capture · create and edit', () => {
  it('creates a record and it appears in the list without restarting', async () => {
    const fake = new FakeEngine()
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('0 records')
    await user.click(screen.getByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Notes/ })
    await user.type(await within(form).findByLabelText(/Title/), 'Pay rent')
    await user.type(within(form).getByLabelText('Priority'), '3')
    await user.type(within(form).getByLabelText('Cost'), '99.90')
    await user.type(within(form).getByLabelText('Due date'), '2026-12-15')
    await user.click(within(form).getByLabelText('Pinned'))
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Record #1 saved.')).toBeInTheDocument()
    expect(fake.tables.notes![0]).toMatchObject({ title: 'Pay rent', priority: 3, cost: '99.90', due: '2026-12-15', pinned: true, status: 'open' })
    expect(await screen.findByText('1 record')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByText('Pay rent')).toBeInTheDocument()
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('a change made by someone else (the AI) appears in the list when the engine notifies', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    await screen.findByText('0 records')
    act(() => {
      fake.insert('notes', { title: 'Added by the AI', status: 'open' })
      fake.notify({ tables: ['notes'] })
    })
    expect(await within(await screen.findByRole('table')).findByText('Added by the AI')).toBeInTheDocument()
    expect(await screen.findByText('1 record')).toBeInTheDocument()
  })

  it('edits a record: sends only what changed and with expect_updated_at', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    expect(await within(form).findByLabelText(/Title/)).toHaveValue('Buy milk')
    expect(within(form).getByLabelText('Cost')).toHaveValue('10.50')
    await user.clear(within(form).getByLabelText(/Title/))
    await user.type(within(form).getByLabelText(/Title/), 'Buy oat milk')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await screen.findByText('Record #1 saved.')
    const patch = fake.requests.filter((r) => r.method === 'PATCH').at(-1)!
    expect(patch.body).toMatchObject({ values: { title: 'Buy oat milk' }, expect_updated_at: '2026-11-22T10:00:00.000000Z' })
    expect(Object.keys((patch.body as { values: object }).values)).toEqual(['title'])
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByText('Buy oat milk').length).toBeGreaterThan(0))
  })

  it('emptying a field sends null; choosing a relation and several tags sends ids', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    await user.clear(await within(form).findByLabelText('Priority'))
    await user.selectOptions(within(form).getByLabelText('Parent'), 'Write report')
    await user.click(await within(form).findByRole('checkbox', { name: /later/ }))
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await screen.findByText('Record #1 saved.')
    const patch = fake.requests.filter((r) => r.method === 'PATCH').at(-1)!
    expect(patch.body).toMatchObject({ values: { priority: null, parent: 2, tags: [2] } })
  })

  it('deletes with confirmation', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Call Ana' }))
    const form = await screen.findByRole('form')
    await user.click(await within(form).findByRole('button', { name: 'Delete' }))
    expect(fake.tables.notes).toHaveLength(3)
    await user.click(within(form).getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByText('Record #3 deleted.')).toBeInTheDocument()
    expect(fake.tables.notes).toHaveLength(2)
    await screen.findByText('2 records')
  })

  it('a value that does not fit is not saved and the rejection names the field and the rule next to the field', async () => {
    const fake = new FakeEngine()
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('0 records')
    await user.click(screen.getByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Notes/ })
    await user.type(await within(form).findByLabelText('Priority'), '9')
    await user.type(await within(form).findByLabelText('Cost'), '1.234')
    await user.click(within(form).getByRole('button', { name: 'Save' }))

    const title = form.querySelector('[data-field="title"]') as HTMLElement
    expect(await within(title).findByText('title is required.')).toBeInTheDocument()
    expect(within(title).getByText('required')).toBeInTheDocument()
    expect(within(title).getByLabelText(/Title/)).toHaveAttribute('aria-invalid', 'true')
    const priority = form.querySelector('[data-field="priority"]') as HTMLElement
    expect(within(priority).getByText('priority must be at most 5.')).toBeInTheDocument()
    expect(within(priority).getByText('max')).toBeInTheDocument()
    const cost = form.querySelector('[data-field="cost"]') as HTMLElement
    expect(within(cost).getByText('decimals')).toBeInTheDocument()
    // Nothing was saved and the form stays open with what was typed.
    expect(fake.tables.notes).toHaveLength(0)
    expect(within(form).getByLabelText('Priority')).toHaveValue(9)
    // The corrected field is sent again and saved.
    await user.type(within(form).getByLabelText(/Title/), 'Ok')
    await user.clear(within(form).getByLabelText('Priority'))
    await user.clear(within(form).getByLabelText('Cost'))
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await screen.findByText('Record #1 saved.')
  })

  it('the header says who changed it in words, not the raw group, and the AI by its name', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.tables.notes![0]!.updated_by = 'ai:claude-code'
    fake.tables.notes![1]!.updated_by = 'ai'
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    let form = await screen.findByRole('form')
    expect(await within(form).findByText(/Last changed by AI · claude-code,/)).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Write report' }))
    form = await screen.findByRole('form')
    expect(await within(form).findByText(/Last changed by AI,/)).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Call Ana' }))
    form = await screen.findByRole('form')
    expect(await within(form).findByText(/Last changed by Person,/)).toBeInTheDocument()
  })

  it('the rejection for a record changed since it was read is reported without losing what was typed', async () => {
    const fake = new FakeEngine()
    seed(fake)
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    fake.tables.notes![0]!.updated_at = '2026-11-22T11:00:00.000000Z'
    await user.type(await within(form).findByLabelText(/Title/), '!')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await within(form).findByText('The record changed since you read it.')).toBeInTheDocument()
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Buy milk!')
  })
})

describe('capture · values', () => {
  const baseOf = (f: { type: string }) => f.type as never

  it('on create it sends only what has a value; on edit only what changed', () => {
    const fields: FieldRule[] = NOTE_FIELDS
    const initial = initialValues(fields, baseOf)
    expect(initial.status).toBe('open')
    expect(initial.pinned).toBe(false)
    expect(buildWriteValues('create', fields, baseOf, { ...initial, title: 'A', priority: '3' }, initial)).toEqual({ title: 'A', status: 'open', priority: 3, pinned: false })
    const record = { id: 1, title: 'A', priority: 3, parent: { id: 7, label: 'x' }, tags: [{ id: 1, label: 'a' }] }
    const edit = initialValues(fields, baseOf, record)
    expect(edit.parent).toBe(7)
    expect(edit.tags).toEqual([1])
    expect(buildWriteValues('edit', fields, baseOf, { ...edit, priority: '4', parent: undefined }, edit)).toEqual({ priority: 4, parent: null })
  })

  it('an unreadable integer is sent as is so the engine states the rule', () => {
    expect(toWriteValue('integer', ' 12 ')).toBe(12)
    expect(toWriteValue('integer', '1.5')).toBe('1.5')
    expect(toWriteValue('decimal', ' 3.10 ')).toBe('3.10')
    expect(toWriteValue('multi_relation', [])).toEqual([])
    expect(isEmpty([])).toBe(true)
  })

  it('distributes the engine problems among their fields and the general ones', () => {
    const error = new EngineError(422, 'validation_failed', 'm', [
      { field: 'title', rule: 'required', message: 'a' },
      { field: 'ghost', rule: 'unknown_field', message: 'b' },
      { rule: 'x', message: 'c' },
    ])
    const mapped = mapErrors(error, new Set(['title']))
    expect([...mapped.byField.keys()]).toEqual(['title'])
    expect(mapped.general.map((d) => d.message)).toEqual(['b', 'c'])
  })

  it('builds the contract filter by field type', () => {
    const baseOfName = (name: string) => (name === 'priority' ? 'integer' : name === 'pinned' ? 'boolean' : 'text')
    expect(
      toFilter(
        [
          { field: 'priority', op: 'between', value: '1', value2: '3' },
          { field: 'pinned', op: 'eq', value: 'true', value2: '' },
          { field: 'title', op: 'empty', value: '', value2: '' },
        ],
        baseOfName,
      ),
    ).toEqual([
      { field: 'priority', op: 'between', value: 1, value2: 3 },
      { field: 'pinned', op: 'eq', value: true },
      { field: 'title', op: 'empty' },
    ])
  })
})
