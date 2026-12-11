import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'

function engine(over: Partial<FakeEngine['ai']['production']> = {}) {
  const fake = new FakeEngine()
  fake.capabilities.push('production')
  fake.ai.production = { ...fake.ai.production, ...over }
  return fake
}
const REQUEST = { id: 7, state: 'pending' as const, note: 'Add a field <b>now</b>', requested_by: 'ai:my-ai' as never, requested_at: '2026-11-22T10:00:00Z', decided_at: null, decided_by: null }

describe('production in the shell', () => {
  it('says the mode, discreetly, and its button opens the engine screen', async () => {
    const fake = engine({ mode: 'production' })
    renderApp(fake, { language: 'es' })
    const badge = await screen.findByRole('button', { name: 'En producción' })
    await userEvent.setup().click(badge)
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'production', args: {} }]))
    // With nothing pending and no differing files, there are no notices.
    expect(document.querySelector('.works-request, .production-differs')).toBeNull()
  })

  it('in works by AI request it marks it; it updates when the engine signals', async () => {
    const fake = engine({ mode: 'production' })
    renderApp(fake)
    await screen.findByRole('button', { name: 'In production' })
    fake.ai.production = { ...fake.ai.production, mode: 'works', asked_by_ai: { request: 7, requested_by: 'ai:my-ai' as never, at: '2026-11-22T10:00:00Z' } }
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    expect(await screen.findByRole('button', { name: 'In works' })).toBeInTheDocument()
    expect(screen.getByText('Back to works because your AI asked')).toBeInTheDocument()
  })

  it('warns of the files that differ from the snapshot, which and how many, and is read again on returning to the page', async () => {
    const fake = engine({ mode: 'production' })
    renderApp(fake, { language: 'es' })
    await screen.findByRole('button', { name: 'En producción' })
    fake.ai.production = { ...fake.ai.production, differs: [{ path: 'app/screens/notes/screen.json', change: 'changed' }, { path: 'app/x.json', change: 'added' }], differs_total: 5 }
    act(() => void window.dispatchEvent(new Event('focus')))
    const notice = await screen.findByRole('status', { name: 'Cambios que no surten efecto' })
    expect(notice).toHaveTextContent('5 archivos de la app cambiaron y no surten efecto')
    expect(within(notice).getAllByRole('listitem', { hidden: true }).map((li) => li.textContent)).toEqual(['app/screens/notes/screen.json cambiado', 'app/x.json nuevo'])
    expect(notice).toHaveTextContent('y 3 más')
  })

  it('the AI request is notified with its reason as text; the button opens the engine screen and the page confirms nothing', async () => {
    const fake = engine({ mode: 'production', request: REQUEST })
    renderApp(fake, { language: 'es' })
    const notice = await screen.findByRole('status', { name: 'Tu IA pide volver a obra' })
    expect(notice).toHaveTextContent('Su motivo: Add a field <b>now</b>')
    expect(notice.querySelector('b')).toBeNull()
    await userEvent.setup().click(within(notice).getByRole('button', { name: 'Revisar y decidir' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'production', args: {} }]))
    expect(fake.requests.filter((r) => r.method !== 'GET').map((r) => r.path)).toEqual(['/v1/apps/my_app/panels/production/open'])
    // Once decided, the notice goes away on its own.
    fake.ai.production = { ...fake.ai.production, request: null }
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Tu IA pide volver a obra' })).toBeNull())
  })

  it('an engine that does not offer it is not asked', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    await screen.findByRole('table')
    expect(fake.requests.some((r) => r.path.endsWith('/production'))).toBe(false)
    expect(document.querySelector('.production-badge')).toBeNull()
  })
})
