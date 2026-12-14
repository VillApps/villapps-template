import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'

// During a load or a sync, notices for the same table arrive every few ms: the open list does not stack
// reads, it reads one at a time and at most one every `min_refetch_ms`, and in the end it shows the latest.

describe('capture · the open list under a stream of change notices', () => {
  it('slow reads do not pile up: one at a time, and the last write shows', async () => {
    const fake = new FakeEngine()
    fake.minRefetchMs = 50
    fake.insert('notes', { title: 'First', status: 'open' })
    let inFlight = 0
    let most = 0
    let reads = 0
    const real = fake.fetch
    const slow: typeof fetch = async (input, init) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (!path.endsWith('/screens/app.notes/records') || (init?.method ?? 'GET') !== 'GET') return real(input, init)
      inFlight += 1
      reads += 1
      most = Math.max(most, inFlight)
      try {
        await new Promise((resolve) => setTimeout(resolve, 200))
        return await real(input, init)
      } finally {
        inFlight -= 1
      }
    }
    Object.assign(fake, { fetch: slow })
    renderApp(fake)
    expect(await screen.findByText('First', {}, { timeout: 3000 })).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBe(1))
    await waitFor(() => expect(inFlight).toBe(0), { timeout: 3000 })
    const before = reads
    most = 0
    for (let i = 0; i < 8; i++) {
      act(() => {
        fake.insert('notes', { title: `Row ${i}`, status: 'open' })
        fake.notify({ tables: ['notes'] })
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    expect(await screen.findByText('Row 7', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(most).toBe(1)
    expect(reads - before).toBeLessThanOrEqual(4)
  })
})
