import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../../testing/render'
import { engineWith } from '../../../testing/screens'

// A screen with `tracking` (route tracking): the points come in only through the phone, so the page
// lists them and offers no create or edit; with `allows: ["delete"]` deleting is offered.
const TRACKING = { point: 'position', person: 'who', time: 'captured', schedule: [{ days: ['mon', 'tue'], from: '08:00', to: '18:00' }], delete_after_days: 90 }

function setup(allows: string[] = ['delete']) {
  const fake = engineWith({
    name: 'route_points',
    title: 'Route points',
    fields: [
      { name: 'position', type: 'location' },
      { name: 'who', type: 'text' },
      { name: 'captured', type: 'datetime' },
    ],
    columns: ['who', 'position'],
    extra: { allows, tracking: TRACKING },
  })
  fake.insert('route_points', { who: 'ana', position: '19.43,-99.13', captured: '2026-12-01T09:00:00-06:00' })
  fake.insert('route_points', { who: 'ana', position: '19.44,-99.14', captured: '2026-12-01T09:00:10-06:00' })
  return fake
}

describe('a screen with tracking', () => {
  it('lists its points and offers no adding or saving changes; deleting yes', async () => {
    const fake = setup()
    const user = userEvent.setup()
    renderApp(fake)
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByText('ana')).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()

    await user.click(within(table).getAllByText('ana')[0]!)
    expect(await screen.findByRole('button', { name: /^Delete/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(fake.requests.filter((r) => /\/records/.test(r.path) && r.method !== 'GET' && r.method !== 'DELETE')).toEqual([])
  })

  it('control: without the allows restriction, the same screen does offer «New» (the test above measures something)', async () => {
    renderApp(setup(['create', 'edit', 'delete']))
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
  })
})
