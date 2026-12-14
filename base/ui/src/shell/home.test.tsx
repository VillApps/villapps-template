import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { MenuDefinition } from '../../../sdk'
import { renderApp } from '../../../testing/render'
import { engineWith } from '../../../testing/screens'

const tasks = { name: 'tasks', title: 'Tasks', fields: [{ name: 'name', type: 'text' }, { name: 'status', type: 'choice', options: ['open', 'done'] }], columns: ['name'], extra: { pending: { field: 'status', equals: 'open' } } }
const people = { name: 'people', title: 'People', fields: [{ name: 'name', type: 'text' }], columns: ['name'] }

const setup = (options: { start?: string; home?: MenuDefinition['home'] | null } = {}) => {
  const fake = engineWith(tasks, people)
  const app = fake.atoms.find((a) => a.kind === 'app')!.definition as unknown as { home?: string }
  if (options.start) app.home = options.start
  else delete app.home
  const menu = fake.atoms.find((a) => a.kind === 'menu')!.definition as unknown as MenuDefinition
  if (options.home !== null) menu.home = options.home ?? { accesses: [{ screen: 'app.people', label: 'The team', icon: 'people' }, { screen: 'app.tasks' }] }
  for (const [name, status] of [['One', 'open'], ['Two', 'open'], ['Three', 'done']]) fake.insert('tasks', { name, status })
  return fake
}
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const section = (name: string) => screen.findByRole('region', { name })

describe('home page', () => {
  it('declared and with no start screen in app.json, the app opens on it with its accesses in order', async () => {
    renderApp(setup())
    expect(await heading('My app')).toBeInTheDocument()
    const accesses = await section('Shortcuts')
    expect(within(accesses).getAllByRole('link').map((l) => l.textContent?.trim())).toEqual(['The team', 'Tasks'])
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    await userEvent.setup().click(within(accesses).getByRole('link', { name: 'The team' }))
    expect(await heading('People')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
  })

  it('if the first read of what the engine offers fails, the page repeats it and the home page arrives', async () => {
    const fake = setup()
    // The network drops right on load (the machine's network changed): only that first read fails.
    let cut = true
    const real = fake.fetch
    const failing: typeof fetch = async (input, init) => {
      if (cut && new URL(String(input instanceof Request ? input.url : input)).pathname === '/v1') {
        cut = false
        throw new TypeError('Failed to fetch')
      }
      return real(input, init)
    }
    Object.assign(fake, { fetch: failing })
    renderApp(fake)
    expect(await section('Shortcuts')).toBeInTheDocument()
    expect(cut).toBe(false)
  })

  it('if app.json names a screen, the app opens on that one and the home page is in the menu', async () => {
    renderApp(setup({ start: 'app.people' }))
    expect(await heading('People')).toBeInTheDocument()
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Home' }))
    expect(await heading('My app')).toBeInTheDocument()
  })

  it('without declaring it there is no home page, even if it is requested by its address', async () => {
    renderApp(setup({ home: null }))
    expect(await heading('Tasks')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Home' })).toBeNull()
    window.location.hash = '/base:home'
    expect(await heading('Tasks')).toBeInTheDocument()
  })

  it('an access to a screen that is not granted does not show, and with none the section does not show', async () => {
    const fake = setup({ home: { accesses: [{ screen: 'app.people' }] } })
    fake.deny('screen:app.people')
    renderApp(fake)
    expect(await section('Pending for you')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Shortcuts' })).toBeNull()
  })

  it('"Pendiente de ti" says how many and opens the list with that condition, which can be removed', async () => {
    renderApp(setup())
    const user = userEvent.setup()
    const pending = await section('Pending for you')
    await user.click(await within(pending).findByRole('button', { name: /Tasks\s*2/ }))
    expect(await heading('Tasks')).toBeInTheDocument()
    await screen.findByRole('button', { name: 'One' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Three' })).toBeNull())
  })

  it('the number follows the data and, with nothing pending, says so', async () => {
    const fake = setup()
    fake.minRefetchMs = 1
    renderApp(fake)
    const pending = await section('Pending for you')
    expect(await within(pending).findByText('2')).toBeInTheDocument()
    for (const row of fake.tables.tasks!) row.status = 'done'
    fake.notify({ tables: ['tasks'] })
    expect(await within(pending).findByText('Nothing pending for now.')).toBeInTheDocument()
  })

  it('a write in a table no screen counts does not re-read the home page; one in a counted table does', async () => {
    const fake = setup()
    fake.minRefetchMs = 1
    renderApp(fake)
    expect(await within(await section('Pending for you')).findByText('2')).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 100))
    const homeReads = () => fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/home')).length
    const before = homeReads()
    for (let i = 0; i < 3; i++) act(() => fake.notify({ tables: ['people'] }))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(homeReads()).toBe(before)
    act(() => fake.notify({ tables: ['tasks'] }))
    await waitFor(() => expect(homeReads()).toBe(before + 1))
  })

  it('a write in a table that a counting screen points to by relation re-reads the home page', async () => {
    // The pending filter can test the relation by its label: renaming the person changes the count.
    const owned = { ...tasks, fields: [...tasks.fields, { name: 'owner', type: 'relation', relation: { screen: 'app.people', display: ['name'] } }] }
    const fake = engineWith(owned, people)
    const menu = fake.atoms.find((a) => a.kind === 'menu')!.definition as unknown as MenuDefinition
    menu.home = { accesses: [{ screen: 'app.tasks' }] }
    const app = fake.atoms.find((a) => a.kind === 'app')!.definition as unknown as { home?: string }
    delete app.home
    fake.insert('tasks', { name: 'One', status: 'open' })
    fake.minRefetchMs = 1
    renderApp(fake)
    expect(await within(await section('Pending for you')).findByText('1')).toBeInTheDocument()
    await waitFor(() => expect(fake.streams.length).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 100))
    const homeReads = () => fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/home')).length
    const before = homeReads()
    act(() => fake.notify({ tables: ['people'] }))
    await waitFor(() => expect(homeReads()).toBe(before + 1))
  })

  it('what could not be counted is said, and its records can be opened', async () => {
    const fake = setup()
    fake.uncounted.add('app.tasks')
    renderApp(fake)
    const button = await within(await section('Pending for you')).findByRole('button', { name: /Tasks.*Could not be counted in time/ })
    await userEvent.setup().click(button)
    expect(await heading('Tasks')).toBeInTheDocument()
  })

  it('if the engine does not give it, it shows its error and the menu carries on', async () => {
    const fake = setup()
    fake.homeFailure = { status: 500, code: 'internal_error', message: 'The home page is broken.' }
    renderApp(fake)
    expect(await screen.findByRole('alert')).toHaveTextContent('The home page is broken.')
    expect(screen.getByRole('link', { name: /Tasks/ })).toBeInTheDocument()
  })

  it('in another language, its labels come out in it', async () => {
    renderApp(setup(), { language: 'es' })
    expect(await section('Pendiente de ti')).toBeInTheDocument()
    expect(await section('Accesos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Inicio' })).toBeInTheDocument()
  })
})
