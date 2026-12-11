import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { atomEntry, FakeEngine, renderApp } from '@villapps/base/testing'
import definition from './screen.json'

// The example's report through the usual door: the shell finds it because its report.ts sits next to its
// screen.json, and the custom chart type (`charts/tally/Chart.tsx`) because it is in its folder. It only runs when what
// is shown is the example.
describe.skipIf(process.env.VILLAPPS_TEST_APP !== 'example')('example · notes report', () => {
  function engine() {
    const fake = new FakeEngine()
    fake.minRefetchMs = 20
    // Like its SQL: one row per status, priority and due month, with how many notes, their cost and how many are pinned.
    const summed = (notes: Array<Record<string, unknown>>) => {
      const groups = new Map<string, unknown[]>()
      for (const n of notes) {
        const month = typeof n.due === 'string' ? `${n.due.slice(0, 7)}-01` : null
        const key = JSON.stringify([n.status ?? null, n.priority ?? null, month])
        const g = (groups.get(key) as [unknown, unknown, unknown, number, number | null, number] | undefined) ?? [n.status ?? null, n.priority ?? null, month, 0, null, 0]
        g[3] += 1
        if (n.cost !== null && n.cost !== undefined) g[4] = (g[4] ?? 0) + Number(n.cost)
        if (n.pinned === true) g[5] += 1
        groups.set(key, g)
      }
      return [...groups.values()].map((g) => [g[0], g[1], g[2], g[3], g[4] === null ? null : (g[4] as number).toFixed(2), g[5]])
    }
    fake.defineQuery({
      id: 'app.notes_for_report',
      tablesRead: ['notes'],
      columns: [
        { name: 'status', type: 'text' },
        { name: 'priority', type: 'integer' },
        { name: 'due_month', type: 'date' },
        { name: 'notes', type: 'integer' },
        { name: 'cost', type: 'decimal' },
        { name: 'pinned', type: 'integer' },
      ],
      params: [{ name: 'since', type: 'date' }, { name: 'until', type: 'date' }, { name: 'status', type: 'text' }],
      reads: ['field:app.notes.cost'],
      run: (p, f) => summed((f.tables.notes ?? []).filter((n) => (!p.since || String(n.due ?? '') >= String(p.since)) && (!p.until || (n.due && String(n.due) <= String(p.until))) && (!p.status || n.status === p.status))),
    })
    fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.report', ref: 'screen:app.report' as never, file: 'app/screens/report/screen.json', definition: definition as never }))
    ;(fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries.push({ label: 'Report', screen: 'app.report' })
    return fake
  }

  async function open(fake: FakeEngine) {
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /Report/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Report' })).toBeInTheDocument()
    return user
  }

  it('renders its indicators, its charts and the custom type, and updates by itself', async () => {
    const fake = engine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1, cost: '10.00', due: '2026-01-05' })
    fake.insert('notes', { title: 'b', status: 'done', priority: 3, cost: '5.50', due: '2026-02-07', pinned: true })
    const user = await open(fake)
    expect(await within(await screen.findByRole('article', { name: 'Notes' })).findByText('2')).toBeInTheDocument()
    expect(await within(await screen.findByRole('article', { name: 'Open' })).findByText('1')).toBeInTheDocument()
    expect(await within(await screen.findByRole('article', { name: 'Total cost' })).findByText('15.50')).toBeInTheDocument()
    expect(await within(await screen.findByRole('article', { name: 'Pinned' })).findByText('1')).toBeInTheDocument()
    expect(await within(await screen.findByRole('article', { name: 'Notes by status' })).findByRole('group', { name: 'Notes by status' })).toBeInTheDocument()
    const tally = await screen.findByRole('article', { name: 'Notes by priority' })
    // The report's `values`: the custom type and the detail show the name of priority 3, and the detail lists its rows.
    await user.click(await within(tally).findByRole('button', { name: 'Medium' }))
    const behind = await within(tally).findByRole('region', { name: 'Rows behind Medium' })
    expect(behind).toHaveTextContent('Rows: 1')
    expect(within(behind).getAllByRole('row')[1]).toHaveTextContent(/^DoneMedium/)

    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => {
      fake.insert('notes', { title: 'c', status: 'open', priority: 3, cost: '1.00' })
      fake.notify({ tables: ['notes'] })
    })
    expect(await within(await screen.findByRole('article', { name: 'Notes' })).findByText('3')).toBeInTheDocument()
  })

  it('the filter narrows all its pieces, and the table and the grouped view show their rows and their total', async () => {
    const fake = engine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1, cost: '10.00', due: '2026-01-05' })
    fake.insert('notes', { title: 'b', status: 'done', priority: 3, cost: '5.50', due: '2026-02-07' })
    const user = await open(fake)
    const grouped = await screen.findByRole('article', { name: 'Notes by status and priority' })
    expect(await within(grouped).findByRole('row', { name: /Grand total/ })).toHaveTextContent('15.50')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Done')
    expect(await within(await screen.findByRole('article', { name: 'Total cost' })).findByText('5.50')).toBeInTheDocument()
    await waitFor(() => expect(within(grouped).getByRole('row', { name: /Grand total/ })).toHaveTextContent('5.50'))
    expect(within(await screen.findByRole('article', { name: 'Costliest groups' })).getAllByRole('row')).toHaveLength(2)
  })

  it('if the person reserves the cost from the AI, no figure or chart of that query shows it', async () => {
    const fake = engine()
    fake.insert('notes', { title: 'a', status: 'open', priority: 1, cost: '10.00' })
    fake.deny('field:app.notes.cost')
    await open(fake)
    const cost = await screen.findByRole('article', { name: 'Total cost' })
    await waitFor(() => expect(cost).toHaveAttribute('data-withheld', 'true'))
    expect(cost).not.toHaveTextContent('10')
    expect(await screen.findByRole('article', { name: 'Cost by status' })).toHaveAttribute('data-withheld', 'true')
    for (const name of ['Costliest groups', 'Notes by status and priority']) {
      const piece = await screen.findByRole('article', { name })
      expect(piece).toHaveAttribute('data-withheld', 'true')
      expect(within(piece).queryByRole('table')).toBeNull()
    }
  })
})
