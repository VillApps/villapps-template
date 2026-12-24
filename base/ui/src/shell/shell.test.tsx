import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
import { initialsOf, readCollapsed } from './menuCollapsed'
import { engineWith } from '../../../testing/screens'
import type { MenuDefinition } from '../../../sdk'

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

  it('with the menu reduced to icons, a refusal of the engine is said next to the button, with its reason', async () => {
    const user = userEvent.setup()
    window.localStorage.clear()
    const fake = new FakeEngine()
    fake.panelFailure = { status: 409, code: 'conflict', message: 'A screen of this app is already open.' }
    const { container } = renderApp(fake)
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    await user.click(nav.querySelector<HTMLButtonElement>('.sidebar-toggle')!)
    expect(container.querySelector('.shell')).toHaveClass('menu-collapsed')
    await user.click(within(nav.querySelector('.sidebar-foot') as HTMLElement).getByRole('button', { name: 'Messages' }))
    const alert = await within(nav.querySelector('.sidebar-foot') as HTMLElement).findByRole('alert')
    expect(alert).toHaveClass('panel-failure')
    expect(alert).toHaveTextContent('The engine screen could not be opened. A screen of this app is already open.')
    window.localStorage.clear()
  })

  it('an engine that answers it did not open the screen is not silence: the button says so', async () => {
    const user = userEvent.setup()
    const fake = new FakeEngine()
    fake.panelNotOpened = true
    renderApp(fake)
    const nav = await screen.findByRole('navigation', { name: 'App menu' })
    await user.click(within(nav.querySelector('.sidebar-foot') as HTMLElement).getByRole('button', { name: 'Messages' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'messages', args: {} }]))
    expect(await within(nav.querySelector('.sidebar-foot') as HTMLElement).findByRole('alert')).toHaveTextContent('The engine screen could not be opened.')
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

  it('a trimmed or rejected limit is read as the plain sentence of the engine, without codes', async () => {
    const fake = new FakeEngine()
    const trimmed = 'Rows per query: the app asks for 1000000 and this computer allows 100000.'
    const broken = 'app/limits.json was not applied: "memoria" is not a VillApps limit.'
    fake.diagnostics = [
      { ...brokenScreenDiagnostic, file: 'app/limits.json', atom: undefined, field: '/query_max_rows', rule: 'limited_by_machine', severity: 'warning', using_last_valid: false, message: trimmed },
      { ...brokenScreenDiagnostic, file: 'app/limits.json', atom: undefined, field: '/memoria', rule: 'invalid_limits', message: broken },
    ]
    renderApp(fake)
    const warnings = await screen.findByRole('status', { name: 'Notes about the app files (nothing stops working)' })
    expect(within(warnings).getByRole('listitem')).toHaveTextContent(trimmed)
    expect(within(warnings).getByRole('listitem').textContent).toBe(trimmed)
    expect(within(warnings).getByRole('listitem')).toHaveAttribute('data-rule', 'limited_by_machine')
    expect(within(screen.getByRole('alert', { name: 'Some app files have problems' })).getByRole('listitem').textContent).toBe(broken)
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

describe('shell · menu reduced to icons', () => {
  const tasks = { name: 'tasks', title: 'Tasks', fields: [{ name: 'name', type: 'text' }, { name: 'status', type: 'choice', options: ['open', 'done'] }], columns: ['name'], extra: { pending: { field: 'status', equals: 'open' } } }
  const people = { name: 'people', title: 'People', fields: [{ name: 'name', type: 'text' }], columns: ['name'] }
  const reports = { name: 'reports', title: 'Monthly reports', fields: [{ name: 'name', type: 'text' }], columns: ['name'] }

  // Tasks (with its counter) and People in a group; «Monthly reports» has no icon.
  const setup = () => {
    const fake = engineWith(tasks, people, reports)
    const menu = fake.atoms.find((a) => a.kind === 'menu')!.definition as unknown as MenuDefinition
    menu.entries = [
      { label: 'Tasks', icon: 'table', screen: 'app.tasks' },
      { label: 'Monthly reports', screen: 'app.reports' },
      { label: 'Team', items: [{ label: 'People', icon: 'people', screen: 'app.people' }] },
    ] as never
    fake.insert('tasks', { name: 'One', status: 'open' })
    fake.insert('tasks', { name: 'Two', status: 'open' })
    return fake
  }
  const menu = async (language = 'en') => (await screen.findByRole('navigation', { name: language === 'es' ? 'Menú de la app' : /./ })) as HTMLElement
  const toggle = (nav: HTMLElement) => nav.querySelector<HTMLButtonElement>('.sidebar-toggle')!

  beforeEach(() => window.localStorage.clear())
  afterEach(() => {
    delete (window as { __VILLAPPS_SESSION__?: unknown }).__VILLAPPS_SESSION__
  })

  // The window of another person's app: a new, empty storage in each opening and the choice in the session.
  const remote = (menu_collapsed?: boolean) => {
    const fake = setup()
    fake.capabilities.push('window-menu')
    window.__VILLAPPS_SESSION__ = { door: 'http://127.0.0.1:41000', token: 't', app: fake.appId, ...(menu_collapsed ? { menu_collapsed } : {}) }
    return fake
  }

  it('what the engine remembered is there from the first paint, and each press is told to it', async () => {
    const user = userEvent.setup()
    const fake = remote(true)
    const painted: boolean[] = []
    const watch = new MutationObserver(() => {
      const shell = document.querySelector('.shell')
      if (shell) painted.push(shell.classList.contains('menu-collapsed'))
    })
    watch.observe(document.body, { childList: true, subtree: true })
    const first = renderApp(fake)
    const nav = await menu()
    watch.disconnect()
    expect(painted.length).toBeGreaterThan(0)
    expect(painted).not.toContain(false)
    for (const told of [false, true, false]) {
      await user.click(toggle(nav))
      await waitFor(() => expect(fake.windowMenus.at(-1)).toBe(told))
    }
    // The page reloads in the same window: the last press wins over what the window was opened with.
    first.unmount()
    const second = renderApp(fake)
    await menu()
    expect(second.container.querySelector('.shell')).not.toHaveClass('menu-collapsed')
  })

  it('the second press does not wait for the first, and the last choice stays even if the first arrives late', async () => {
    const user = userEvent.setup()
    // What the engine keeps; the first save only reaches it when it is let through.
    const kept: boolean[] = []
    let letThrough = () => {}
    const save = vi.spyOn(EngineClient.prototype, 'setWindowMenu').mockImplementation(async (_app, collapsed) => {
      if (save.mock.calls.length === 1) await new Promise<void>((resolve) => { letThrough = resolve })
      kept.push(collapsed)
    })
    renderApp(remote())
    const nav = await menu()
    await user.click(toggle(nav))
    await user.click(toggle(nav))
    expect(kept).toEqual([false])
    await act(async () => letThrough())
    expect(kept).toEqual([false, true, false])
    save.mockRestore()
  })

  it('a press made before the engine says what it can do is told to it afterwards; without a press, nothing is', async () => {
    const user = userEvent.setup()
    const fake = remote()
    const info = await fake.client('en').getEngine()
    let answer = () => {}
    const getEngine = vi.spyOn(EngineClient.prototype, 'getEngine').mockImplementation(() => new Promise((resolve) => { answer = () => resolve(info) }))
    const first = renderApp(fake)
    await user.click(toggle(await menu()))
    expect(fake.windowMenus).toEqual([])
    await act(async () => answer())
    await waitFor(() => expect(fake.windowMenus).toEqual([true]))
    first.unmount()
    renderApp(fake)
    await menu()
    await act(async () => answer())
    await screen.findByRole('link', { name: /Tasks/ })
    expect(fake.windowMenus).toEqual([true])
    getEngine.mockRestore()
  })

  it('an engine without the capability is not told, and the choice stays in the storage of the page', async () => {
    const user = userEvent.setup()
    const fake = setup()
    const called = vi.spyOn(EngineClient.prototype, 'setWindowMenu')
    renderApp(fake)
    await user.click(toggle(await menu()))
    expect(called).not.toHaveBeenCalled()
    expect(readCollapsed(fake.appId)).toBe(true)
    called.mockRestore()
  })

  it('an engine that fails to keep the choice does not break the menu nor show an error', async () => {
    const user = userEvent.setup()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fake = remote()
    fake.windowMenuFails = true
    const { container } = renderApp(fake)
    const nav = await menu()
    await user.click(toggle(nav))
    await waitFor(() => expect(warn).toHaveBeenCalledWith('The engine could not keep the menu choice', expect.anything()))
    expect(container.querySelector('.shell')).toHaveClass('menu-collapsed')
    expect(screen.queryByRole('alert')).toBeNull()
    fake.windowMenuFails = false
    await user.click(toggle(nav))
    await waitFor(() => expect(fake.windowMenus).toEqual([false]))
    warn.mockRestore()
  })

  it('starts open; its button reduces it and another press brings it back', async () => {
    const user = userEvent.setup()
    const { container } = renderApp(setup())
    const nav = await menu()
    expect(container.querySelector('.shell')).not.toHaveClass('menu-collapsed')
    expect(toggle(nav)).toHaveAttribute('aria-expanded', 'true')
    expect(toggle(nav)).toHaveAccessibleName('Icons only')
    await user.click(toggle(nav))
    expect(container.querySelector('.shell')).toHaveClass('menu-collapsed')
    expect(toggle(nav)).toHaveAttribute('aria-expanded', 'false')
    expect(toggle(nav)).toHaveAccessibleName('Show the menu')
    await user.click(toggle(nav))
    expect(container.querySelector('.shell')).not.toHaveClass('menu-collapsed')
  })

  it('the choice is kept when changing screen and when the app is opened again', async () => {
    const user = userEvent.setup()
    const fake = setup()
    const first = renderApp(fake)
    const nav = await menu()
    await user.click(toggle(nav))
    await user.click(within(nav).getByRole('link', { name: /People/ }))
    expect(first.container.querySelector('.shell')).toHaveClass('menu-collapsed')
    expect(readCollapsed(fake.appId)).toBe(true)
    first.unmount()
    const second = renderApp(fake)
    await menu()
    // Painted already collapsed in the first render: the open menu never shows first.
    expect(second.container.querySelector('.shell')).toHaveClass('menu-collapsed')
    await user.click(toggle(second.container.querySelector('nav')!))
    expect(readCollapsed(fake.appId)).toBe(false)
  })

  it('an entry without an icon shows its initials and one with an icon does not; the groups keep their name for the reader', async () => {
    const user = userEvent.setup()
    const { container } = renderApp(setup())
    const nav = await menu()
    await user.click(toggle(nav))
    const initials = [...nav.querySelectorAll('.nav-initials')]
    expect(initials.map((i) => i.textContent)).toEqual(['MR'])
    expect(initials[0]).toHaveAttribute('aria-hidden', 'true')
    expect(within(nav).getByRole('link', { name: 'Monthly reports' })).toContainElement(initials[0] as HTMLElement)
    expect(container.querySelectorAll('.group')).toHaveLength(1)
    expect(container.querySelector('.group-label')).toHaveTextContent('Team')
  })

  it('every collapsed entry keeps its name as tooltip, its current mark and its counter', async () => {
    const user = userEvent.setup()
    renderApp(setup())
    const nav = await menu()
    await user.click(toggle(nav))
    const tasksLink = within(nav).getByRole('link', { name: /Tasks/ })
    expect(tasksLink).toHaveAttribute('data-tip', 'Tasks')
    expect(tasksLink).toHaveAttribute('aria-current', 'page')
    expect(await within(nav).findByRole('button', { name: 'Pending: 2' })).toBeInTheDocument()
    for (const entry of nav.querySelectorAll<HTMLElement>('a, button.nav-link')) expect(entry.getAttribute('data-tip')).toBeTruthy()
    expect(within(nav).getByRole('button', { name: /Messages/ })).toHaveAttribute('data-tip', 'Messages')
  })

  it.each(['en', 'es', 'zh-CN', 'hi', 'ar', 'ru'])('in %s no collapsed entry is left without a name or out of reach of the keyboard', async (language) => {
    const user = userEvent.setup()
    const fake = setup()
    window.localStorage.setItem(`villapps.menu.collapsed.${fake.appId}`, '1')
    renderApp(fake, { language })
    const nav = await menu(language)
    expect(nav.closest('.shell')).toHaveClass('menu-collapsed')
    const interactive = [...nav.querySelectorAll<HTMLElement>('a[href], button')]
    expect(interactive.length).toBeGreaterThan(6)
    for (const el of interactive) {
      expect(el.getAttribute('tabindex'), el.outerHTML).not.toBe('-1')
      expect(el.closest('[aria-hidden="true"], [hidden]')).toBeNull()
      // The tooltip is the very name the reader announces (the initials are hidden from it).
      if (el.classList.contains('pending-badge')) expect(el).toHaveAccessibleName(/\S/)
      else {
        expect(el.dataset.tip, el.outerHTML).toBeTruthy()
        expect(el).toHaveAccessibleName(el.dataset.tip!)
      }
    }
    // The keyboard goes through all of them, one after another.
    const reached = new Set<Element>()
    const wanted = new Set(interactive)
    for (let i = 0; i < 40 && [...wanted].some((el) => !reached.has(el)); i++) {
      await user.tab()
      reached.add(document.activeElement!)
    }
    expect([...wanted].filter((el) => !reached.has(el)).map((el) => el.outerHTML)).toEqual([])
    expect(toggle(nav).getAttribute('aria-label')).toBeTruthy()
  })

  it('inside another app there is no toggle and the menu stays open, even if the person had reduced it', async () => {
    const fake = new FakeEngine()
    window.localStorage.setItem(`villapps.menu.collapsed.${fake.appId}`, '1')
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
    expect(container.querySelector('.sidebar-toggle')).toBeNull()
    expect(container.querySelector('.shell')).not.toHaveClass('menu-collapsed')
  })

  it('a storage that fails keeps the menu working: it reduces, and says it could not remember', async () => {
    const user = userEvent.setup()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage full')
    })
    const { container } = renderApp(setup())
    const nav = await menu()
    await user.click(toggle(nav))
    expect(container.querySelector('.shell')).toHaveClass('menu-collapsed')
    expect(warn).toHaveBeenCalled()
    set.mockRestore()
    warn.mockRestore()
  })

  it('a storage that refuses to read, or that is not there, leaves the menu open and working', async () => {
    const user = userEvent.setup()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(readCollapsed('app', { getItem: () => { throw new Error('denied') } })).toBe(false)
    expect(readCollapsed('app', null)).toBe(false)
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const { container } = renderApp(setup())
    const nav = await menu()
    expect(container.querySelector('.shell')).not.toHaveClass('menu-collapsed')
    await user.click(toggle(nav))
    expect(container.querySelector('.shell')).toHaveClass('menu-collapsed')
    await user.click(toggle(nav))
    expect(container.querySelector('.shell')).not.toHaveClass('menu-collapsed')
    get.mockRestore()
    remove.mockRestore()
    warn.mockRestore()
  })

  it('the initials are two letters of the name and never empty', () => {
    expect(initialsOf('Monthly reports')).toBe('MR')
    expect(initialsOf('Tareas')).toBe('TA')
    expect(initialsOf('  ')).toBe('')
    expect(initialsOf('客户管理')).toBe('客户')
    expect(initialsOf('Ñandú azul')).toBe('ÑA')
  })

  it('on a narrow window the menu is the stacked one: the reduced-bar rules and the toggle exist only from 761px', () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    // What is left once the blocks of `@media (min-width: 761px…)` are taken out is what a narrow window sees.
    let outside = ''
    for (let i = 0; i < source.length; ) {
      const at = source.indexOf('@media (min-width: 761px', i)
      if (at < 0) {
        outside += source.slice(i)
        break
      }
      outside += source.slice(i, at)
      let depth = 0
      let j = source.indexOf('{', at)
      for (; j < source.length; j++) {
        if (source[j] === '{') depth++
        else if (source[j] === '}' && --depth === 0) break
      }
      i = j + 1
    }
    expect(outside).not.toMatch(/menu-collapsed/)
    expect(outside).toMatch(/\.sidebar button\.nav-link\.sidebar-toggle, \.nav-initials \{ display: none; \}/)
    // A transition on the layout never advances in a hidden window (the AI's): the menu would stay wide.
    expect(source).not.toMatch(/\.shell[^{}]*\{[^}]*transition/)
    expect(source).not.toMatch(/grid-template-columns\s*[\d.]+m?s/)
  })
})
