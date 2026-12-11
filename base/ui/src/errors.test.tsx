import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense, lazy, useMemo, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../../testing/fake-engine'
import { renderApp } from '../../testing/render'
import { ErrorBoundary } from './ErrorBoundary'
import { I18nProvider } from './i18n/I18n'
import { ViewHost } from './views/ViewHost'

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})

function Boom(): never {
  throw new Error('kaboom')
}

describe('per-piece error boundaries', () => {
  it('a piece that fails shows its error and the others carry on', () => {
    const spy = quiet()
    render(
      <I18nProvider language="en" appLanguage="en">
        <ErrorBoundary name="field type app.broken (Editor)">
          <Boom />
        </ErrorBoundary>
        <p>the rest keeps working</p>
      </I18nProvider>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('This piece failed: field type app.broken (Editor)')
    expect(screen.getByRole('alert')).toHaveTextContent('kaboom')
    expect(screen.getByText('the rest keeps working')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('a module that does not load (rejected lazy) falls into its boundary and can be retried', async () => {
    const spy = quiet()
    let attempt = 0
    const make = () => lazy(() => (++attempt === 1 ? Promise.reject(new Error('cannot import')) : Promise.resolve({ default: () => <p>now it works</p> })))
    function Host() {
      const [n, setN] = useState(0)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const Component = useMemo(make, [n])
      return (
        <ErrorBoundary name="screen app.x" onRetry={() => setN((x) => x + 1)}>
          <Suspense fallback="…">
            <Component />
          </Suspense>
        </ErrorBoundary>
      )
    }
    const user = userEvent.setup()
    render(
      <I18nProvider language="en" appLanguage="en">
        <Host />
      </I18nProvider>,
    )
    expect(await screen.findByText('cannot import')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('now it works')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('the boundary re-arms when its key changes (the file was fixed)', () => {
    const spy = quiet()
    let broken = true
    const Piece = () => (broken ? <Boom /> : <p>fixed</p>)
    const tree = (key: number) => (
      <I18nProvider language="en" appLanguage="en">
        <ErrorBoundary name="p" resetKey={key}>
          <Piece />
        </ErrorBoundary>
      </I18nProvider>
    )
    const { rerender } = render(tree(1))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    broken = false
    rerender(tree(2))
    expect(screen.getByText('fixed')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('a custom screen without its View.tsx says so and does not bring the menu down', async () => {
    const fake = new FakeEngine()
    fake.atoms.push({
      kind: 'screen',
      id: 'app.custom',
      ref: 'screen:app.custom',
      file: 'app/screens/custom/screen.json',
      state: 'valid',
      granted: true,
      definition: { kind: 'screen', id: 'app.custom', title: 'Custom', view: 'custom' } as never,
    })
    renderApp(fake)
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    window.location.hash = '/app.custom'
    expect(await screen.findByText(/its own view but it was not found at app\/screens\/custom\/View.tsx/)).toBeInTheDocument()
    expect(screen.getByRole('navigation')).toBeInTheDocument()
  })

  it('ViewHost without a view says where it expects it', () => {
    render(
      <I18nProvider language="es" appLanguage="es">
        <ViewHost screenId="app.nada" screen={{ kind: 'screen', id: 'app.nada', title: 'x', view: 'custom' }} />
      </I18nProvider>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('app/screens/nada/View.tsx')
  })
})
