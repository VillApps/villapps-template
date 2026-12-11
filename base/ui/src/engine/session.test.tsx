import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { App } from '../App'

afterEach(() => {
  delete (window as { __VILLAPPS_SESSION__?: unknown }).__VILLAPPS_SESSION__
})

describe('session renewed by the window · without reloading or remounting', () => {
  it('what is on screen stays (row, form with what was typed), the stream reopens with the new session and saving uses the new one', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Existing', status: 'open' })
    const client = fake.client('en')
    client.followSession({ app: fake.appId })
    window.location.hash = ''
    const user = userEvent.setup()
    render(<App client={client} appId={fake.appId} preferredLanguages={['en']} />)
    const cell = () => screen.getByText('Existing', { selector: '.cell-text' })
    const row = await screen.findByText('Existing', { selector: '.cell-text' })
    await waitFor(() => expect(fake.streams.length).toBe(1))
    await waitFor(() => expect(fake.requests.filter((r) => r.path.endsWith('/atoms')).length).toBe(2))
    await user.click(screen.getByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Notes/ })
    const title = await within(form).findByLabelText(/Title/)
    await user.type(title, 'Half written')

    // The window withdraws the old session and hands over the new one, without reloading the page.
    fake.announceSession(fake.renewSession())
    await waitFor(() => expect(fake.streams.length).toBe(2))
    expect(fake.streams[1]!.token).toBe('fake-session-1')
    // What was there is still the same: neither the row nor the field was remounted, and what was typed is there.
    expect(cell()).toBe(row)
    expect(screen.getByLabelText(/Title/)).toBe(title)
    expect(title).toHaveValue('Half written')
    // The "disconnected" banner does not stay.
    await waitFor(() => expect(screen.queryByText(/disconnected|lost/i)).toBeNull())

    await user.click(within(screen.getByRole('form', { name: /New: Notes/ })).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Record #\d+ saved/)).toBeInTheDocument()
    const write = fake.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/records')).at(-1)!
    expect(write.headers.get('Authorization')).toBe('Bearer fake-session-1')
  })
})
