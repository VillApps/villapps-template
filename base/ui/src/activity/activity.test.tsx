import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'

// To test that a failure of the view does not take down the rest: `boom.on` makes it throw when it renders.
const boom = vi.hoisted(() => ({ on: false }))
vi.mock('../engine/useAudit', async (original) => {
  const real = await original<typeof import('../engine/useAudit')>()
  return {
    ...real,
    useAudit: (options?: Parameters<typeof real.useAudit>[0]) => {
      if (boom.on) throw new Error('kaboom in the activity')
      return real.useAudit(options)
    },
  }
})

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})
const streamOpen = (fake: FakeEngine) => waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))

async function openActivity(fake: FakeEngine, language = 'en') {
  fake.minRefetchMs = 20
  const view = renderApp(fake, { language })
  const user = userEvent.setup()
  const nav = await screen.findByRole('navigation')
  await user.click(within(nav).getByRole('link', { name: language === 'es' ? 'Actividad' : 'Activity' }))
  return { user, view, nav }
}

const rows = () => screen.queryAllByRole('row').slice(1)

describe('activity · the base view', () => {
  it('every app gets it without declaring anything: a link apart from the app menu, which opens it', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ record: 4 })
    const { nav } = await openActivity(fake)
    expect(fake.atoms.some((a) => a.id.includes('activity'))).toBe(false)
    const link = within(nav).getByRole('link', { name: 'Activity' })
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByRole('heading', { level: 1, name: 'Activity' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: /Notes/ })).not.toHaveAttribute('aria-current')
  })

  it('lists who (person or AI with its name), through where, when (local and exact time), the action, the screen by its title and the record', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ actor: { group: 'ai', name: 'claude-code', via: 'control_channel' }, action: 'create', screen: 'app.notes', record: 643, at: '2026-11-22T17:30:12.481Z' })
    fake.addAudit({ actor: { group: 'owner', via: 'app_page' }, action: 'update', screen: 'app.tags', record: 2, at: '2026-11-22T17:31:00.000Z' })
    fake.addAudit({ actor: { group: 'owner', via: 'engine_screen' }, action: 'delete', screen: 'app.notes', record: 7, at: '2026-11-22T17:32:00.000Z' })
    fake.addAudit({ actor: { group: 'owner', via: 'engine_screen' }, action: 'import', screen: null, record: null, at: '2026-11-22T17:33:00.000Z' })
    await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(4))
    // The most recent first.
    const [imported, deleted, edited, created] = rows() as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
    expect(within(created).getByText('AI · claude-code')).toBeInTheDocument()
    expect(within(created).getByText('AI connector')).toBeInTheDocument()
    expect(within(created).getByText('Created')).toBeInTheDocument()
    expect(within(created).getByText('Notes')).toBeInTheDocument()
    expect(within(created).getByText('#643')).toBeInTheDocument()
    const time = created.querySelector('time')!
    expect(time).toHaveAttribute('datetime', '2026-11-22T17:30:12.481Z')
    expect(time).toHaveAttribute('title', '2026-11-22T17:30:12.481Z')
    expect(time.textContent).toBe(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date('2026-11-22T17:30:12.481Z')))
    expect(within(edited).getByText('Person')).toBeInTheDocument()
    expect(within(edited).getByText('App page')).toBeInTheDocument()
    expect(within(edited).getByText('Edited')).toBeInTheDocument()
    expect(within(edited).getByText('Tags')).toBeInTheDocument()
    expect(within(deleted).getByText('Deleted')).toBeInTheDocument()
    expect(within(deleted).getByText('Engine screen')).toBeInTheDocument()
    expect(within(imported).getByText('Import')).toBeInTheDocument()
    expect(within(imported).getAllByText('—')).toHaveLength(2)
  })

  it('an AI with no declared name is called AI, and a screen that no longer exists is shown by its id', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ actor: { group: 'ai', via: 'control_channel' }, screen: 'app.gone' })
    await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('AI')).toBeInTheDocument()
    expect(within(rows()[0]!).getByText('app.gone')).toBeInTheDocument()
  })

  it('paginates with "Cargar más" until there is no more', async () => {
    const fake = new FakeEngine()
    fake.autoNotify = false
    for (let i = 1; i <= 60; i++) fake.addAudit({ record: i })
    const { user } = await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(25))
    expect(within(rows()[0]!).getByText('#60')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(rows()).toHaveLength(50))
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(rows()).toHaveLength(60))
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
    expect(within(rows()[59]!).getByText('#1')).toBeInTheDocument()
  })

  it('filters by who and by screen, and asks the engine for it (it does not hide on the page)', async () => {
    const fake = new FakeEngine()
    fake.autoNotify = false
    fake.addAudit({ record: 1 })
    fake.addAudit({ actor: { group: 'owner', via: 'app_page' }, record: 2 })
    fake.addAudit({ screen: 'app.tags', record: 3 })
    const { user } = await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(3))
    await user.selectOptions(screen.getByLabelText('Who'), 'owner')
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('#2')).toBeInTheDocument()
    expect(fake.audits[fake.audits.length - 1]).toMatchObject({ group: 'owner' })
    await user.selectOptions(screen.getByLabelText('Who'), '')
    await user.selectOptions(screen.getByLabelText('Screen'), 'app.tags')
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('#3')).toBeInTheDocument()
    expect(fake.audits[fake.audits.length - 1]).toMatchObject({ screen: 'app.tags' })
    await user.selectOptions(screen.getByLabelText('Who'), 'owner')
    expect(await screen.findByText('No activity matches those filters.')).toBeInTheDocument()
    // Screens denied to the AI are not offered as a filter.
    expect(within(screen.getByLabelText('Screen')).queryByRole('option', { name: 'Secret' })).toBeNull()
  })

  it('a write made with the view open appears without reloading: the AI one and the person one through the page', async () => {
    const fake = new FakeEngine()
    await openActivity(fake)
    expect(await screen.findByText('No activity yet.')).toBeInTheDocument()
    await streamOpen(fake)
    act(() => void fake.addAudit({ record: 11 }))
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('AI · claude-code')).toBeInTheDocument()
    // The person creates a note with the page API; the fake engine records it as `owner` through `app_page`.
    await act(async () => {
      await fake.client().createRecord('my_app', 'app.notes', { title: 'Hello', status: 'open' })
    })
    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(within(rows()[0]!).getByText('Person')).toBeInTheDocument()
    expect(within(rows()[0]!).getByText('Created')).toBeInTheDocument()
  })

  it('shows only what the engine returns: what belongs to a denied screen is not there', async () => {
    const fake = new FakeEngine()
    fake.autoNotify = false
    fake.addAudit({ screen: 'app.secret', record: 1 })
    fake.addAudit({ screen: 'app.notes', record: 2 })
    await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('#2')).toBeInTheDocument()
  })

  it('comes out in Spanish with the template texts', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ action: 'update' })
    await openActivity(fake, 'es')
    expect(await screen.findByRole('heading', { level: 1, name: 'Actividad' })).toBeInTheDocument()
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('Editó')).toBeInTheDocument()
    expect(within(rows()[0]!).getByText('Conector de la IA')).toBeInTheDocument()
    expect(within(rows()[0]!).getByText('IA · claude-code')).toBeInTheDocument()
  })
})

describe('activity · isolated from the rest of the app', () => {
  it('if the engine denies or fails the log, it says so in its place, lets you retry and the menu and screens carry on', async () => {
    const fake = new FakeEngine()
    fake.auditFailure = { status: 500, code: 'internal_error', message: 'The audit exploded.' }
    const { user, nav } = await openActivity(fake)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The activity could not be read.')
    expect(alert).toHaveTextContent('The audit exploded.')
    fake.auditFailure = null
    fake.addAudit({ record: 5 })
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(within(nav).getByRole('link', { name: /Tags/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tags' })).toBeInTheDocument()
  })

  it('if the view itself fails to render, its error stays in its place and the app carries on', async () => {
    quiet()
    boom.on = true
    try {
      const fake = new FakeEngine()
      const { user, nav } = await openActivity(fake)
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('This piece failed: activity')
      expect(alert).toHaveTextContent('kaboom in the activity')
      // The menu stays alive and another screen opens.
      await user.click(within(nav).getByRole('link', { name: /Notes/ }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
      expect(screen.queryByRole('alert', { name: /activity/ })).toBeNull()
    } finally {
      boom.on = false
      vi.restoreAllMocks()
    }
  })

  it('a guest is shown by name, group and door; the AI, with the name of its registered client', async () => {
    const fake = new FakeEngine()
    fake.addAudit({
      actor: { group: 'captura', via: 'app_page', door: 'network', person: { account: '42', name: 'Ana' } },
      action: 'update',
      screen: 'app.notes',
      record: 3,
      at: '2026-11-22T17:30:00.000Z',
    })
    fake.addAudit({
      actor: { group: 'ai', name: 'x', via: 'control_channel', door: 'local', client: { name: 'Mi cliente', registered: true } },
      screen: 'app.notes',
      record: 4,
      at: '2026-11-22T17:31:00.000Z',
    })
    fake.addAudit({
      actor: { group: 'ai', via: 'control_channel', client: { name: 'otro', registered: false } },
      screen: 'app.notes',
      record: 5,
      at: '2026-11-22T17:32:00.000Z',
    })
    await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(3))
    const [declared, registered, guest] = rows() as [HTMLElement, HTMLElement, HTMLElement]
    expect(within(guest).getByText('Ana')).toBeInTheDocument()
    expect(within(guest).getByText('Group captura · From another device')).toBeInTheDocument()
    expect(within(registered).getByText('AI · Mi cliente')).toBeInTheDocument()
    expect(within(declared).getByText('AI · otro (unregistered)')).toBeInTheDocument()
    // The "who" filter offers what already appeared: the group and the person.
    const options = within(screen.getByLabelText('Who')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(expect.arrayContaining(['Administrators', 'Group captura', 'Ana']))
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText('Who'), 'person:42')
    await waitFor(() => expect(fake.audits.at(-1)).toMatchObject({ person: '42' }))
    // The fake engine filters like the real one: only what Ana did remains.
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0] as HTMLElement).getByText('Ana')).toBeInTheDocument()
  })

  it('the network door does not say "red local" (someone coming through the internet also enters) and the phone is said in words', async () => {
    // The log of a write does not say which transport it arrived by: `door: network` is the local network or the
    // internet.
    const fake = new FakeEngine()
    fake.addAudit({
      actor: { group: 'clientes', via: 'companion', door: 'network', person: { account: '42', name: 'Ana' } },
      action: 'create',
      screen: 'app.notes',
      record: 5,
      at: '2026-11-22T17:30:00.000Z',
    })
    await openActivity(fake, 'es')
    await waitFor(() => expect(rows()).toHaveLength(1))
    const row = rows()[0] as HTMLElement
    expect(within(row).getByText('Grupo clientes · Desde otro equipo')).toBeInTheDocument()
    expect(within(row).getByText('Celular')).toBeInTheDocument()
    expect(within(row).queryByText(/red local/)).toBeNull()
    expect(within(row).queryByText('companion')).toBeNull()
  })
})

describe('activity · entries from the internet', () => {
  const actor = { group: 'entry', via: 'entry', door: 'network', entry: 'app.contact' } as const

  it('what arrived through an entry is said by the entry and its route, not as a guest or as a group', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ actor: { ...actor }, action: 'create', screen: 'app.notes', record: 9 })
    await openActivity(fake, 'es')
    await waitFor(() => expect(rows()).toHaveLength(1))
    const row = rows()[0] as HTMLElement
    expect(within(row).getByText('Entrada app.contact')).toBeInTheDocument()
    expect(within(row).getByText('Entrada de internet')).toBeInTheDocument()
    expect(within(row).getByText('Creó')).toBeInTheDocument()
    expect(within(row).queryByText(/Invitado|Grupo|otro equipo/)).toBeNull()
    const who = screen.getByLabelText('Quién')
    expect(within(who).getAllByRole('option').map((o) => o.textContent)).toContain('Entrada de internet')
    await userEvent.setup().selectOptions(who, 'entry')
    await waitFor(() => expect(fake.audits.at(-1)).toMatchObject({ group: 'entry' }))
  })

  it('created and revoked links and rejected submissions are said in words', async () => {
    const fake = new FakeEngine()
    for (const action of ['entry_link_created', 'entry_link_revoked'] as const) fake.addAudit({ actor: { group: 'owner', via: 'engine_screen' }, action, screen: null, record: null })
    fake.addAudit({ actor: { ...actor }, action: 'entry_rejected', screen: null, record: null })
    await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(3))
    for (const text of ['Entry link created', 'Entry link revoked', 'Entry submission rejected']) expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('the author of a record that arrived through an entry is the entry', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'From outside', created_by: 'entry:app.contact', updated_by: 'entry:app.contact' })
    renderApp(fake, { language: 'en' })
    await userEvent.setup().click(await screen.findByText('From outside'))
    expect(await screen.findByText(/Entry app\.contact/)).toBeInTheDocument()
  })
})

describe('activity · AI steps', () => {
  const step = (status: string, extra: Record<string, unknown>) => ({
    actor: { group: 'ai', name: 'claude-code', via: 'control_channel' },
    action: 'ai_step',
    screen: null,
    record: null,
    after: {
      '@step': 'app.classify',
      '@run': 1,
      '@status': status,
      '@rule': null,
      '@client': null,
      '@client_version': null,
      '@process': 'complaints',
      '@record': 'app.complaints/12',
      '@input': '{"complaint":{"id":12,"text":"late"}}',
      '@output': null,
      '@attempts': 0,
      '@duration_ms': 0,
      ...extra,
    },
  })

  it('says in words a step that answered, one that failed with its cause and one that was denied, with its process, its AI and what it received and answered', async () => {
    const fake = new FakeEngine()
    fake.addAudit(
      step('answered', {
        '@client': 'claude',
        '@client_version': '2.1.332',
        '@criterion': 'owner',
        '@output': '{"level":"normal","reason":"a delay"}',
        '@attempts': 1,
        '@duration_ms': 3166,
      }) as never,
    )
    fake.addAudit(step('failed', { '@rule': 'ai_client_not_signed_in', '@client': 'claude', '@criterion': 'default', '@attempts': 1, '@duration_ms': 120 }) as never)
    fake.addAudit(step('denied', { '@rule': 'denied', '@criterion': null, '@process': null, '@record': null, '@input': '{}' }) as never)
    const { user } = await openActivity(fake)
    await waitFor(() => expect(screen.getAllByText('AI step')).toHaveLength(3))
    const runs = document.querySelectorAll('tr.activity-step')
    const [denied, failed, answered] = [...runs] as [HTMLElement, HTMLElement, HTMLElement]
    expect(answered.dataset.status).toBe('answered')
    expect(within(answered).getByText('Answered')).toBeInTheDocument()
    expect(answered.textContent).toContain('Process: complaints')
    expect(answered.textContent).toContain('For: app.complaints/12')
    expect(answered.textContent).toContain('AI asked: claude 2.1.332')
    expect(answered.textContent).toContain("Rule: the owner's")
    expect(answered.textContent).toContain('Took 3.2 s')
    await user.click(within(answered).getByText('See what it received and what it answered'))
    expect(within(answered).getByText('What it received')).toBeInTheDocument()
    expect(within(answered).getByText(/"level": "normal"/)).toBeInTheDocument()
    expect(within(answered).getByText(/"text": "late"/)).toBeInTheDocument()

    expect(within(failed).getByText('Failed: the chosen AI is not signed in')).toBeInTheDocument()
    expect(within(failed).queryByText('What it answered')).toBeNull()
    expect(failed.textContent).toContain('Rule: the factory one')
    expect(failed.textContent).toContain('Took 0.1 s')

    expect(within(denied).getByText('Denied: not allowed to run this step or to read what it needs')).toBeInTheDocument()
    expect(denied.textContent).not.toContain('Process:')
    expect(denied.textContent).not.toContain('Took')
    expect(denied.textContent).not.toContain('Rule:')
    // The screen column says the step (its id if the app no longer declares it).
    expect(screen.getAllByText('app.classify')).toHaveLength(3)
  })

  it('a run that did not reach the AI does not say that the AI received or was consulted, and says what was going to be sent', async () => {
    const fake = new FakeEngine()
    for (const rule of ['ai_client_not_installed', 'ai_step_daily_limit', 'ai_step_busy', 'ai_client_not_chosen']) {
      fake.addAudit(step('failed', { '@rule': rule, '@client': 'claude', '@attempts': 0, '@duration_ms': 0 }) as never)
    }
    fake.addAudit(step('denied', { '@rule': 'denied' }) as never)
    const { user } = await openActivity(fake)
    await waitFor(() => expect(document.querySelectorAll('tr.activity-step')).toHaveLength(5))
    for (const run of document.querySelectorAll<HTMLElement>('tr.activity-step')) {
      expect(run.textContent).toContain('It did not reach the AI')
      expect(run.textContent).not.toContain('AI asked')
      await user.click(within(run).getByText('See what was going to be sent'))
      expect(within(run).getByText('What was going to be sent')).toBeInTheDocument()
      expect(within(run).queryByText('What it received')).toBeNull()
    }
  })

  it('a run that reached the AI and had no valid response shows what it answered and did not match, apart from the output', async () => {
    const fake = new FakeEngine()
    fake.addAudit(
      step('failed', {
        '@rule': 'ai_step_answer_invalid',
        '@client': 'claude',
        '@client_version': '2.1.332',
        '@attempts': 2,
        '@duration_ms': 5000,
        '@answer_rejected': '{"level":"high","reason":"x"}',
      }) as never,
    )
    const { user } = await openActivity(fake)
    const run = await waitFor(() => {
      const r = document.querySelector<HTMLElement>('tr.activity-step')
      if (!r) throw new Error('aún no')
      return r
    })
    expect(run.textContent).toContain('AI asked: claude 2.1.332')
    expect(run.textContent).not.toContain('did not reach')
    await user.click(within(run).getByText('See what it received and what it answered'))
    expect(within(run).getByText('What it received')).toBeInTheDocument()
    expect(within(run).getByText('What it answered (did not fit)')).toBeInTheDocument()
    expect(within(run).getByText(/"level": "high"/)).toBeInTheDocument()
    expect(within(run).queryByText('What it answered')).toBeNull()
  })

  it('a run that the engine closed on startup (ai_step_interrupted) says it was interrupted', async () => {
    const fake = new FakeEngine()
    fake.addAudit(step('failed', { '@rule': 'ai_step_interrupted', '@client': 'claude', '@attempts': 0, '@duration_ms': 4000 }) as never)
    await openActivity(fake)
    await waitFor(() => expect(screen.getByText('Failed: the engine stopped before the run finished')).toBeInTheDocument())
  })

  it('in Spanish, and a cause that the view does not know is said by its rule', async () => {
    const fake = new FakeEngine()
    fake.addAudit(step('failed', { '@rule': 'ai_new_rule' }) as never)
    await openActivity(fake, 'es')
    expect(await screen.findByText('Falló: regla ai_new_rule')).toBeInTheDocument()
    expect(screen.getByText('Paso de IA')).toBeInTheDocument()
  })
})

describe('activity · sensitive data', () => {
  it('says retiró; reads, prints, purges and what the engine notes from its log do not reach the page (they show up in "Registros guardados")', async () => {
    const fake = new FakeEngine()
    fake.addAudit({ action: 'read', record: 1 })
    fake.addAudit({ action: 'print', record: 1 })
    fake.addAudit({ action: 'purge', record: 3 })
    fake.addAudit({ action: 'audit_tampered', screen: null, record: null })
    fake.addAudit({ action: 'retire', record: 2 })
    await openActivity(fake)
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(within(rows()[0]!).getByText('Retired')).toBeInTheDocument()
    expect(within(rows()[0]!).getByText('#2')).toBeInTheDocument()
  })
})

describe('activity · what an automatic approval decided', () => {
  it('says «Lo aprobó lo que delegaste» when an automatic approval applied the act, and «preparado por una tarea» when a task prepared it', async () => {
    const fake = new FakeEngine()
    fake.addAudit({
      actor: { group: 'owner', via: 'control_channel', proposed_by: { name: 'my-ai', registered: true }, approval: { act: 'a1', by: 'delegation', delegation: 'd1' } } as never,
      action: 'update', screen: 'app.notes', record: 5, at: '2026-11-22T17:30:00.000Z',
    })
    fake.addAudit({
      actor: { group: 'owner', via: 'control_channel', proposed_by: { name: 'my-ai', registered: true, task: 't1' }, approval: { act: 'a2', by: 'task', task: 't1' } } as never,
      action: 'update', screen: 'app.notes', record: 6, at: '2026-11-22T17:31:00.000Z',
    })
    fake.addAudit({
      actor: { group: 'owner', via: 'engine_screen', proposed_by: { name: 'my-ai', registered: true }, approval: { act: 'a3', by: 'engine_screen' } } as never,
      action: 'update', screen: 'app.notes', record: 7, at: '2026-11-22T17:32:00.000Z',
    })
    await openActivity(fake, 'es')
    await waitFor(() => expect(rows()).toHaveLength(3))
    const [byOwner, byTask, byDelegation] = rows() as [HTMLElement, HTMLElement, HTMLElement]
    expect(within(byDelegation).getByText('Lo aprobó lo que delegaste')).toBeInTheDocument()
    expect(within(byTask).getByText('Lo aprobó una tarea')).toBeInTheDocument()
    expect(within(byTask).getByText('Preparado por una tarea')).toBeInTheDocument()
    expect(within(byDelegation).queryByText('Preparado por una tarea')).toBeNull()
    expect(within(byOwner).queryByText(/Lo aprobó/)).toBeNull()
  })
})
