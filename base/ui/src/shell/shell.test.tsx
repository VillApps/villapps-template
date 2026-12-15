import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EngineClient } from '../../../sdk'
import { App } from '../App'
import { atomEntry, brokenScreenDiagnostic } from '../../../testing/fixtures'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { appMenu, firstScreen, mainMenu, visibleMenu } from './menu'
import { EngineProvider, indexAtoms, menuOf } from '../engine/EngineContext'
import { AiPersonProvider } from '../ai-person/AiPerson'
import { buildCatalogWithProblems } from '../i18n/catalog'
import { I18nProvider } from '../i18n/I18n'
import { LiveProvider } from '../live/Live'
import { Shell } from './Shell'

// A system view on disk: `app/screens/reportes/View.tsx`.
vi.mock('../views/sources', () => ({
  viewLoaders: {
    '/x/app/screens/reportes/View.tsx': async () => {
      const { createElement } = await import('react')
      return { default: () => createElement('p', null, 'the system view') }
    },
  },
}))

describe('shell · own screen with the name of a system one', () => {
  it('own.reportes is painted with the base capture, not with the View.tsx of app.reportes', async () => {
    const fake = new FakeEngine()
    for (const origin of ['app', 'own']) {
      fake.atoms.push(
        atomEntry({
          kind: 'screen',
          id: `${origin}.reportes`,
          ref: `screen:${origin}.reportes` as never,
          file: `${origin}/screens/reportes/screen.json`,
          definition: { kind: 'screen', id: `${origin}.reportes`, title: `R ${origin}`, table: 'notes', fields: [{ name: 'title', label: 'Title', type: 'text' }], list: { columns: ['id', 'title'] } } as never,
        }),
      )
    }
    const entries = (fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries
    entries.push({ label: 'Sistema', screen: 'app.reportes' }, { label: 'Propia', screen: 'own.reportes' })
    renderApp(fake)
    const user = userEvent.setup()
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    await user.click(within(nav).getByRole('link', { name: /Sistema/ }))
    expect(await screen.findByText('the system view')).toBeInTheDocument()
    await user.click(within(nav).getByRole('link', { name: /Propia/ }))
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
    expect(screen.queryByText('the system view')).toBeNull()
  })
})

describe('shell · menu derived from what was granted', () => {
  it('shows only the screens that can be seen and hides the group that is left empty', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    expect(within(nav).getByRole('link', { name: /Notes/ })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: /Tags/ })).toBeInTheDocument()
    expect(within(nav).queryByText(/Secret/)).toBeNull()
    expect(within(nav).queryByText(/Hidden group/)).toBeNull()
    expect(within(nav).getByText('Setup')).toBeInTheDocument()
  })

  it('opens the start screen and navigates to another through the menu', async () => {
    const fake = new FakeEngine()
    const { container } = renderApp(fake)
    expect(await screen.findByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
    act(() => screen.getByRole('link', { name: /Tags/ }).click())
    expect(await screen.findByRole('heading', { level: 1, name: 'Tags' })).toBeInTheDocument()
    expect(container.querySelector('[aria-current="page"]')).toHaveTextContent('Tags')
  })

  it('translates the menu into the person\'s language with a fallback to the app\'s', async () => {
    const fake = new FakeEngine()
    renderApp(fake, { language: 'es' })
    const nav = await screen.findByRole('navigation', { name: 'Menú de la app' })
    expect(within(nav).getByRole('link', { name: /Notas/ })).toBeInTheDocument()
    // "Tags" has no Spanish: it is shown as is, not empty.
    expect(within(nav).getByRole('link', { name: /Tags/ })).toBeInTheDocument()
  })

  it('with no declared menu, it offers the granted screens', () => {
    const index = indexAtoms(new FakeEngine().atoms.filter((a) => a.kind !== 'menu'))
    const entries = visibleMenu(null, index.screens)
    expect(entries.map((e) => e.screen)).toEqual(['app.notes', 'app.tags'])
    expect(firstScreen(entries)).toBe('app.notes')
    expect(menuOf(undefined)).toBeNull()
  })
})

describe('shell · «Your project»', () => {
  it('opens the engine screen of the project map and has its own icon, not the one of Activity', async () => {
    const user = userEvent.setup()
    const fake = new FakeEngine()
    renderApp(fake)
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    const project = within(nav).getByRole('button', { name: /Your project/ })
    const activity = within(nav).getByRole('link', { name: /Activity/ })
    const iconOf = (el: HTMLElement) => el.querySelector('svg path')?.getAttribute('d')
    expect(iconOf(project)).toBeTruthy()
    expect(iconOf(project)).not.toBe(iconOf(activity))
    await user.click(project)
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'blueprint', args: {} }]))
  })
})

describe('shell · «Messages» in the foot of the menu', () => {
  const words: Record<string, [string, string]> = { en: ['App menu', 'Messages'], es: ['Menú de la app', 'Mensajes'], ar: ['', 'الرسائل'], hi: ['', 'संदेश'], ru: ['', 'Сообщения'], 'zh-CN': ['', '消息'] }

  it('has the foot with the access, last in the menu, and pressing it asks for the panel with no arguments', async () => {
    const user = userEvent.setup()
    const fake = new FakeEngine()
    const { container } = renderApp(fake)
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    const foot = nav.querySelector('.sidebar-foot')!
    expect(foot).not.toBeNull()
    expect(nav.lastElementChild).toBe(foot)
    expect(foot.previousElementSibling).toBe(nav.querySelector('ul.sidebar-base'))
    const button = within(foot as HTMLElement).getByRole('button', { name: 'Messages' })
    expect(button.getAttribute('data-panel')).toBe('messages')
    expect(container.querySelectorAll('.sidebar-foot')).toHaveLength(1)
    await user.click(button)
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'messages', args: {} }]))
  })

  it.each(Object.keys(words))('says «Messages» in %s', async (language) => {
    const fake = new FakeEngine()
    const { container } = renderApp(fake, { language })
    await screen.findByRole('navigation')
    await waitFor(() => expect(container.querySelector('.sidebar-foot button')).toHaveTextContent(words[language]![1]))
    expect(container.querySelector('.sidebar-foot button')!.textContent).not.toMatch(/Mi |My /)
  })

  it('is not drawn when the engine lacks the messages-panel capability, even with the old messages one', async () => {
    const fake = new FakeEngine()
    fake.capabilities = [...fake.capabilities.filter((c) => c !== 'messages-panel'), 'messages']
    const { container } = renderApp(fake)
    await screen.findByRole('navigation', { name: 'App menu' })
    expect(container.querySelector('.sidebar-foot')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull()
    expect(screen.getByRole('button', { name: /Your project/ })).toBeInTheDocument()
  })

  it('is not drawn when the page is inside another app, though the engine has the capability', async () => {
    const fake = new FakeEngine()
    const { catalog, problems } = buildCatalogWithProblems()
    const { container } = render(
      <EngineProvider client={fake.client('en')} appId={fake.appId} changes="manual">
        <I18nProvider language="en" appLanguage="en" catalog={catalog} problems={problems}>
          <AiPersonProvider>
            <LiveProvider>
              <Shell />
            </LiveProvider>
          </AiPersonProvider>
        </I18nProvider>
      </EngineProvider>,
    )
    await screen.findByRole('navigation', { name: 'App menu' })
    expect(container.querySelector('.sidebar-foot')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull()
  })
})

describe('shell · engine notices', () => {
  it('an invalid file says the file, the field and the rule, and that the last valid version continues', async () => {
    const fake = new FakeEngine()
    fake.diagnostics = [brokenScreenDiagnostic]
    renderApp(fake)
    const alert = await screen.findByRole('alert', { name: 'Some app files have problems' })
    expect(within(alert).getByText('app/screens/notes/screen.json')).toBeInTheDocument()
    expect(within(alert).getByText('/fields/2')).toBeInTheDocument()
    expect(within(alert).getByText('required')).toBeInTheDocument()
    expect(within(alert).getByText(/A choice field needs/)).toBeInTheDocument()
    expect(within(alert).getByText('The app keeps running with the last valid version.')).toBeInTheDocument()
    // The app keeps working with the last valid version.
    expect(await screen.findByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
  })

  it('the notice appears and disappears without reloading when the engine announces that the atoms changed', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    expect(screen.queryByRole('alert', { name: 'Some app files have problems' })).toBeNull()
    fake.diagnostics = [brokenScreenDiagnostic]
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    expect(await screen.findByRole('alert', { name: 'Some app files have problems' })).toBeInTheDocument()
    fake.diagnostics = []
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(screen.queryByRole('alert', { name: 'Some app files have problems' })).toBeNull())
  })

  it('a notice (warning) goes apart and does not say that the piece is unavailable', async () => {
    const fake = new FakeEngine()
    fake.diagnostics = [
      { ...brokenScreenDiagnostic, file: 'app/queries/total.json', atom: 'query:app.total', field: undefined, rule: 'class_not_supported', severity: 'warning', using_last_valid: false, message: 'Not served yet.' },
    ]
    renderApp(fake)
    const status = await screen.findByRole('status', { name: 'Notes about the app files (nothing stops working)' })
    expect(within(status).getByText('class_not_supported')).toBeInTheDocument()
    expect(within(status).queryByText(/unavailable/)).toBeNull()
    expect(screen.queryByRole('alert', { name: 'Some app files have problems' })).toBeNull()
  })

  it('a piece that never had a valid version says why', async () => {
    const fake = new FakeEngine()
    fake.entry('app.tags').state = 'unavailable'
    fake.entry('app.tags').definition = null
    fake.diagnostics = [{ ...brokenScreenDiagnostic, file: 'app/screens/tags/screen.json', atom: 'screen:app.tags', using_last_valid: false }]
    renderApp(fake)
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    act(() => (window.location.hash = '/app.tags'))
    expect(await screen.findByText(/The screen app.tags is unavailable/)).toBeInTheDocument()
    expect(screen.getAllByText('app/screens/tags/screen.json').length).toBeGreaterThan(0)
  })

  it('if the engine does not answer it says so instead of staying blank', async () => {
    const client = new EngineClient({ door: 'http://127.0.0.1:1', token: 'x', fetch: () => Promise.reject(new TypeError('down')) })
    render(<App client={client} appId="my_app" preferredLanguages={['en']} />)
    expect(await screen.findByText('The app could not be read from the engine.')).toBeInTheDocument()
  })
})

describe('shell · it updates without restarting', () => {
  it('an edited screen (screen.json) is seen when the changed atoms are announced', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    const next = { ...fake.screen('app.notes'), title: { en: 'Renamed notes' } }
    act(() => fake.setDefinition('app.notes', next))
    expect(await screen.findByRole('heading', { level: 1, name: 'Renamed notes' })).toBeInTheDocument()
  })

  // The AI adds a field and a capture screen by editing files; the open page shows them without reloading.
  it('a new field and a new capture screen appear with the page open: column, form, menu entry and its capture', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Existing', status: 'open' })
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByRole('heading', { level: 1, name: 'Notes' })
    expect(await screen.findByText('Existing')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: /Risk/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /Projects/ })).toBeNull()

    // The files change: a `risk` field in the notes screen (and in its list) and a `projects` screen with its menu
    // entry.
    const notes = fake.screen('app.notes')
    fake.atoms.push(
      atomEntry({
        kind: 'screen',
        id: 'app.projects',
        ref: 'screen:app.projects' as never,
        file: 'app/screens/projects/screen.json',
        definition: { kind: 'screen', id: 'app.projects', title: 'Projects', table: 'projects', fields: [{ name: 'name', label: 'Name', type: 'text', required: true }], list: { columns: ['id', 'name'] } } as never,
      }),
    )
    const menu = fake.entry('app.main').definition as unknown as { entries: unknown[] }
    act(() => {
      fake.setDefinition('app.main', { ...menu, entries: [...menu.entries, { label: 'Projects', screen: 'app.projects' }] })
      fake.setDefinition('app.notes', {
        ...notes,
        fields: [...(notes.fields ?? []), { name: 'risk', label: 'Risk', type: 'choice', options: ['low', 'high'] }],
        list: { ...notes.list, columns: [...(notes.list?.columns ?? []), 'risk'] },
      })
    })
    expect(await screen.findByRole('columnheader', { name: /Risk/ })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'App menu' })
    await user.click(await within(nav).findByRole('link', { name: /Projects/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Projects' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'New' }))
    await user.type(await screen.findByLabelText(/Name/), 'Project plan')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Record #1 saved/)).toBeInTheDocument()
    expect(fake.tables.projects![0]).toMatchObject({ name: 'Project plan' })
    // The new field is already in the notes form, without anyone reloading the page.
    await user.click(within(nav).getByRole('link', { name: /Notes/ }))
    await user.click(await screen.findByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Notes/ })
    expect(await within(form).findByLabelText('Risk')).toBeInTheDocument()
    // A reload was never requested: a single page, a single change stream.
    expect(fake.streams.length).toBe(1)
  })
})

describe('the own layer of a system', () => {
  const ownScreen = (name: string, extra: Record<string, unknown> = {}) =>
    atomEntry({ kind: 'screen', id: `own.${name}`, ref: `screen:own.${name}` as never, file: `own/screens/${name}/screen.json`, definition: { kind: 'screen', id: `own.${name}`, title: `Own ${name}`, table: name, fields: [], list: { columns: ['id'] }, ...extra } as never })
  const screensOf = (atoms: ReturnType<typeof atomEntry>[]) => new Map(atoms.filter((a) => a.kind === 'screen').map((a) => [a.id, a]))
  const menusOf = (atoms: ReturnType<typeof atomEntry>[]) => new Map(atoms.filter((a) => a.kind === 'menu').map((a) => [a.id, a]))
  const ids = (atoms: ReturnType<typeof atomEntry>[]) => appMenu(menusOf(atoms), screensOf(atoms)).flatMap((e) => e.screen ?? e.items!.map((i) => i.screen))

  it('what is own goes at the end of the menu: its menu and the screens that none names; what is denied and what is hidden, no', () => {
    const base = new FakeEngine().atoms
    expect(ids(base)).toEqual(['app.notes', 'app.tags'])
    const own = [ownScreen('extra'), ownScreen('listed'), ownScreen('hidden', { hidden: true }), { ...ownScreen('denied'), granted: false }]
    const menu = atomEntry({ kind: 'menu', id: 'own.more', ref: 'menu:own.more' as never, definition: { kind: 'menu', id: 'own.more', entries: [{ label: 'Listed', screen: 'own.listed' }] } as never })
    expect(ids([menu, ...own, ...base])).toEqual(['app.notes', 'app.tags', 'own.listed', 'own.extra'])
    // Without the app's menu, an own one does not take its place.
    expect(ids([menu, ...own, ...base.filter((a) => a.kind !== 'menu')])).toEqual(['app.notes', 'app.tags', 'own.listed', 'own.extra'])
  })

  it('the home page is the app menu\'s: an own one does not set it', () => {
    const own = atomEntry({ kind: 'menu', id: 'own.more', ref: 'menu:own.more' as never, definition: { kind: 'menu', id: 'own.more', home: { accesses: [] }, entries: [] } as never })
    const base = new FakeEngine().atoms
    expect(mainMenu(menusOf([own, ...base]))?.id).toBe('app.main')
    expect(mainMenu(menusOf([own]))).toBeNull()
  })
})
