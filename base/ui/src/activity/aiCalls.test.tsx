import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { AiCall } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'

const CALL = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const call = (n: number, over: Partial<AiCall> = {}): AiCall => ({
  call: CALL(n), at: `2026-11-22T10:0${n % 10}:00.000000Z`, client: { name: 'my-ai', registered: true }, proposed: false, records: 1,
  entries: [{ id: n, screen: 'app.notes', action: 'update', record: n, before: { title: 'Old', cost: '1.00' }, after: { title: 'New', cost: '1.00' } }],
  entries_more: 0, undone_by: null, undoes: null, ...over,
})

async function openCalls(fake: FakeEngine, language = 'es') {
  fake.capabilities.push('undo')
  renderApp(fake, { language })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('link', { name: /Actividad/ }))
  await user.click(await screen.findByRole('button', { name: 'Lo que hizo tu IA' }))
  return user
}
const item = (n: number) => document.querySelector<HTMLElement>(`[data-call="${CALL(n)}"].ai-call`)!

describe('activity · what the AI did, by call', () => {
  it('groups writes by call, says what changed and marks what was proposed, what was undone and what undoes', async () => {
    const fake = new FakeEngine()
    fake.ai.calls = [call(3, { undoes: CALL(1), entries: [] }), call(2, { proposed: true, records: 2, client: null }), call(1, { undone_by: CALL(3) })]
    await openCalls(fake)
    await waitFor(() => expect(item(1)).not.toBeNull())
    expect(item(2)).toHaveTextContent('2 registros')
    expect(item(2)).toHaveTextContent('Lo propuso y alguien lo guardó')
    // Only what changed, from what to what.
    expect([...item(2).querySelectorAll('[data-field]')].map((e) => e.textContent)).toEqual(['Título: Old → New'])
    expect(item(1)).toHaveTextContent('Deshecho')
    expect(item(3)).toHaveTextContent('Deshace algo de antes')
    // What was already undone is not offered to undo.
    expect(within(item(1)).queryByRole('button', { name: 'Deshacer' })).toBeNull()
  })

  it('"Deshacer" only asks the engine for its screen with that call; the page undoes nothing', async () => {
    const fake = new FakeEngine()
    fake.ai.calls = [call(1)]
    const user = await openCalls(fake)
    await waitFor(() => expect(item(1)).not.toBeNull())
    await user.click(within(item(1)).getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'undo', args: { focus: CALL(1) } }]))
    expect(fake.requests.filter((r) => r.method !== 'GET').map((r) => r.path)).toEqual(['/v1/apps/my_app/panels/undo/open'])
    // The person undid it in the engine: the write notice sets the mark by itself.
    fake.ai.calls = [call(2, { undoes: CALL(1) }), call(1, { undone_by: CALL(2) })]
    act(() => fake.notify({ tables: ['notes'] }))
    await waitFor(() => expect(item(1)).toHaveTextContent('Deshecho'))
  })

  it('a long call shows ten writes and brings the rest when asked; the list paginates', async () => {
    const fake = new FakeEngine()
    const many = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, screen: 'app.notes', action: 'create' as const, record: i + 1, before: null, after: { title: `N${i + 1}` } }))
    fake.ai.calls = [call(99, { records: 12, entries: many }), ...Array.from({ length: 24 }, (_, i) => call(i + 1))]
    const user = await openCalls(fake)
    await waitFor(() => expect(item(99)).not.toBeNull())
    expect(item(99).querySelectorAll('[data-entry]')).toHaveLength(10)
    await user.click(within(item(99)).getByRole('button', { name: 'Ver 2 más' }))
    await waitFor(() => expect(item(99).querySelectorAll('[data-entry]')).toHaveLength(12))
    expect(document.querySelectorAll('.ai-call')).toHaveLength(20)
    await user.click(screen.getByRole('button', { name: /más/i }))
    await waitFor(() => expect(document.querySelectorAll('.ai-call')).toHaveLength(25))
  })

  it('with changes that arrive before the engine answers, each read is applied and "more" is not lost', async () => {
    const fake = new FakeEngine()
    fake.minRefetchMs = 0
    fake.ai.calls = Array.from({ length: 25 }, (_, i) => call(i + 1))
    const held: Array<() => void> = []
    let hold = false
    const real = fake.fetch
    Object.assign(fake, {
      fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
        const response = await real(i, init)
        if (hold && String(i).includes('/ai-calls')) await new Promise<void>((resolve) => held.push(resolve))
        return response
      },
    })
    const user = await openCalls(fake)
    await waitFor(() => expect(item(1)).not.toBeNull())
    hold = true
    fake.ai.calls = [call(1, { undone_by: CALL(9) }), ...fake.ai.calls.slice(1)]
    act(() => fake.notify({ tables: ['notes'] }))
    await waitFor(() => expect(held).toHaveLength(1))
    // The person asks for more and another change arrives, with the read still on its way: no other is requested nor is
    // this one dropped.
    await user.click(screen.getByRole('button', { name: /más/i }))
    act(() => fake.notify({ tables: ['notes'] }))
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))))
    expect(held).toHaveLength(1)
    act(() => held[0]!())
    await waitFor(() => expect(item(1)).toHaveTextContent('Deshecho'))
    await waitFor(() => expect(held).toHaveLength(2))
    act(() => held[1]!())
    await waitFor(() => expect(document.querySelectorAll('.ai-call')).toHaveLength(25))
    await waitFor(() => expect(held).toHaveLength(3))
    act(() => held[2]!())
    await act(async () => {})
    expect(document.querySelectorAll('.ai-call')).toHaveLength(25)
  })

  it('what the AI asked to undo is announced in the shell and marked in its call; once decided, it goes away', async () => {
    const fake = new FakeEngine()
    fake.ai.calls = [call(1)]
    fake.ai.undoRequests = [{ id: 4, call: CALL(1), state: 'pending', note: 'Wrong month', requested_by: 'ai:my-ai', requested_at: '2026-11-22T10:00:00Z', decided_at: null, decided_by: null }] as never
    const user = await openCalls(fake)
    const notice = await screen.findByRole('status', { name: 'Tu IA pide deshacer' })
    expect(notice).toHaveTextContent('Su motivo: Wrong month')
    await waitFor(() => expect(item(1)).toHaveTextContent('Tu IA pidió deshacerlo'))
    await user.click(within(notice).getByRole('button', { name: 'Revisar y decidir' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'undo', args: { focus: CALL(1) } }]))
    fake.ai.undoRequests = []
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Tu IA pide deshacer' })).toBeNull())
  })

  it('a burst of writes does not ask for the pending undos once per notice', async () => {
    const fake = new FakeEngine()
    await openCalls(fake)
    const asked = () => fake.requests.filter((r) => r.path.endsWith('/undo-requests')).length
    await waitFor(() => expect(asked()).toBeGreaterThan(0))
    const before = asked()
    for (let i = 0; i < 20; i += 1) {
      act(() => fake.notify({ tables: ['notes'] }))
      await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    }
    await waitFor(() => expect(asked()).toBeGreaterThan(before))
    expect(asked() - before).toBeLessThan(5)
  })

  it('the log says what the AI proposed and the person saved; without the capability there is no per-call view', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ actor: { group: 'owner', via: 'app_page', proposed_by: { name: 'my-ai', registered: true } } as never, undoes: CALL(1) } as never)
    renderApp(fake, { language: 'es' })
    await userEvent.setup().click(await screen.findByRole('link', { name: /Actividad/ }))
    expect(await screen.findByText('Lo propuso la IA · my-ai')).toBeInTheDocument()
    expect(screen.getByText('Deshace algo de antes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lo que hizo tu IA' })).toBeNull()
    expect(fake.requests.some((r) => /ai-calls|undo-requests/.test(r.path))).toBe(false)
  })
})
