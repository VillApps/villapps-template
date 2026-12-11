import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { atomEntry } from '../../../testing/fixtures'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'

// The views that "exist on disk" for these tests: they are found by being in `screens/<name>/View.tsx`.
vi.mock('./sources', () => ({
  viewLoaders: {
    '/x/app/screens/good/View.tsx': async () => {
      const { createElement } = await import('react')
      return { default: () => createElement('p', null, 'the good view') }
    },
    '/x/app/screens/boom/View.tsx': async () => {
      const { createElement } = await import('react')
      return {
        default: () => {
          throw new Error('kaboom in the view')
          return createElement('p')
        },
      }
    },
    '/x/app/screens/missing_module/View.tsx': async () => {
      throw new Error('cannot load module')
    },
  },
}))

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})

function withScreens(fake: FakeEngine) {
  const menu = fake.entry('app.main')
  const entries = (menu.definition as unknown as { entries: unknown[] }).entries
  for (const name of ['good', 'boom', 'missing_module']) {
    fake.atoms.push(
      atomEntry({
        kind: 'screen',
        id: `app.${name}`,
        ref: `screen:app.${name}` as never,
        file: `app/screens/${name}/screen.json`,
        // A screen with its View.tsx is drawn with it even if it declares a table and fields: `view: custom` is not needed.
        definition: { kind: 'screen', id: `app.${name}`, title: name, table: 'notes', fields: [{ name: 'title', label: 'Title', type: 'text' }], list: { columns: ['id', 'title'] } } as never,
      }),
    )
    entries.push({ label: name, screen: `app.${name}` })
  }
  return fake
}

describe('own screens · by the presence of their View.tsx', () => {
  it('the screen with a View.tsx next to its screen.json is drawn with it, not with the generic capture', async () => {
    const fake = withScreens(new FakeEngine())
    renderApp(fake)
    const user = userEvent.setup()
    // One without a view is still a capture.
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /good/ }))
    expect(await screen.findByText('the good view')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
    expect(fake.requests.some((r) => r.path.endsWith('/screens/app.good/records'))).toBe(false)
  })

  it('a broken view shows its error in its place and the rest of the app carries on', async () => {
    const spy = quiet()
    const fake = withScreens(new FakeEngine())
    renderApp(fake)
    const user = userEvent.setup()
    const nav = await screen.findByRole('navigation')
    await user.click(within(nav).getByRole('link', { name: /boom/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This piece failed: screen app.boom')
    expect(alert).toHaveTextContent('kaboom in the view')
    // The menu is still alive and another screen opens.
    await user.click(within(nav).getByRole('link', { name: /Notes/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
    expect(screen.queryByText('kaboom in the view')).toBeNull()
    // The Activity view, which belongs to the base, carries on too.
    await user.click(within(nav).getByRole('link', { name: 'Activity' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Activity' })).toBeInTheDocument()
    spy.mockRestore()
  })

  it('a view that fails on import does not bring down the menu, another view or the Activity either', async () => {
    const spy = quiet()
    const fake = withScreens(new FakeEngine())
    renderApp(fake)
    const user = userEvent.setup()
    const nav = await screen.findByRole('navigation')
    await user.click(within(nav).getByRole('link', { name: /missing_module/ }))
    expect(await screen.findByText('cannot load module')).toBeInTheDocument()
    await user.click(within(nav).getByRole('link', { name: /good/ }))
    expect(await screen.findByText('the good view')).toBeInTheDocument()
    await user.click(within(nav).getByRole('link', { name: 'Activity' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Activity' })).toBeInTheDocument()
    spy.mockRestore()
  })

  it('a view module that does not load falls into its boundary and can be retried', async () => {
    const spy = quiet()
    const fake = withScreens(new FakeEngine())
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /missing_module/ }))
    expect(await screen.findByText('cannot load module')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    spy.mockRestore()
  })
})
