import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { WindowCommandAnswer, WindowTarget, WindowView } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { atomEntry } from '../../../testing/fixtures'
import { renderApp } from '../../../testing/render'
import { PersonBridge, type PersonHost } from './bridge'
import { describeFilter, splitFilter } from './filterSeed'
import { Cutter, fieldText, noticesInSight } from './see'

async function open(options: { language?: string; before?: (fake: FakeEngine) => void } = {}) {
  const fake = new FakeEngine()
  fake.capabilities.push('ai-with-person')
  fake.insert('tags', { name: 'urgent' })
  for (let i = 1; i <= 3; i += 1) fake.insert('notes', { title: `Note ${i}`, status: i === 2 ? 'done' : 'open', priority: i, cost: '1.00', pinned: false })
  options.before?.(fake)
  const view = renderApp(fake, { language: options.language ?? 'es' })
  await screen.findByRole('table')
  await waitFor(() => expect(fake.ai.connected).toBe(true))
  const show = async (target: WindowTarget): Promise<WindowCommandAnswer['result']> => {
    let out: WindowCommandAnswer | undefined
    void fake.ai.show(target).then((answer) => (out = answer))
    await waitFor(() => expect(out).toBeDefined())
    // The editor of each field type is loaded separately the first time.
    await waitFor(() => expect(form() && !control('title')).toBeFalsy())
    return out!.result
  }
  const see = async (): Promise<WindowView> => (await fake.ai.see()).view!
  return { fake, view, show, see, user: userEvent.setup() }
}
function intercept(fake: FakeEngine, by: (i: RequestInfo | URL, init: RequestInit | undefined, real: typeof fetch) => Promise<Response>) {
  const real = fake.fetch
  Object.assign(fake, { fetch: (i: RequestInfo | URL, init?: RequestInit) => by(i, init, real) })
}
const form = () => document.querySelector<HTMLFormElement>('form.record-form')
const field = (name: string) => document.querySelector<HTMLElement>(`form.record-form [data-field="${name}"]`)!
const control = (name: string) => field(name)?.querySelector<HTMLInputElement>('input, select, textarea') as HTMLInputElement
const mark = (name: string) => field(name).querySelector('.proposal-mark')?.getAttribute('data-mark') ?? null
const writes = (fake: FakeEngine) => fake.requests.filter((r) => /\/records/.test(r.path) && r.method !== 'GET')

describe('the AI takes the person places', () => {
  it('to a screen with search, filter and sort: it arrives with the list already read that way, and says so', async () => {
    const { fake, show, see } = await open()
    expect(await show({ screen: 'app.notes', search: 'Note', filter: [{ field: 'status', op: 'eq', value: 'open' }], order: '-title' })).toBe('arrived')
    const last = fake.requests.filter((r) => r.path.endsWith('/screens/app.notes/records')).at(-1)!
    expect([last.query.get('search'), last.query.get('order'), JSON.parse(last.query.get('filter')!)]).toEqual(['Note', '-title', [{ field: 'status', op: 'eq', value: 'open' }]])
    expect(screen.getByRole('searchbox')).toHaveValue('Note')
    expect(screen.getByRole('list', { name: 'Filtros activos' })).toHaveTextContent('Estado')
    expect((await see()).list).toMatchObject({ screen: 'app.notes', search: 'Note', order: '-title', filter: [{ field: 'status', op: 'eq', value: 'open' }], offset: 0 })
    // Another command with none of that leaves it clean.
    expect(await show({ screen: 'app.notes' })).toBe('arrived')
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect((await see()).list).toMatchObject({ search: '', order: null, filter: null })
  })

  it('a filter the bar cannot write is sent as is and the person can remove it', async () => {
    const { fake, show, user } = await open()
    const group = { any: [{ field: 'status', op: 'eq', value: 'done' }, { field: 'priority', op: 'gt', value: 2 }] }
    expect(await show({ screen: 'app.notes', filter: [group] as never })).toBe('arrived')
    const asked = screen.getByRole('list', { name: 'Filtros que pidió tu IA' })
    expect(asked).toHaveTextContent('(Estado')
    expect(asked).toHaveTextContent(' o Prioridad')
    const sent = () => fake.requests.filter((r) => r.path.endsWith('/screens/app.notes/records')).at(-1)!.query.get('filter')
    expect(JSON.parse(sent()!)).toEqual([group])
    await user.click(within(asked).getByRole('button'))
    await waitFor(() => expect(sent()).toBeNull())
  })

  it('to another screen, to a record (and only to read it) and to the app views', async () => {
    const { show, see, user } = await open()
    expect(await show({ screen: 'app.tags' })).toBe('arrived')
    expect(await screen.findByRole('heading', { level: 1, name: 'Tags' })).toBeInTheDocument()
    expect(await show({ view: 'activity' })).toBe('arrived')
    expect((await see()).place).toEqual({ kind: 'view', view: 'activity', title: 'Actividad' })
    expect(await show({ view: 'home' })).toBe('arrived')
    expect(await show({ screen: 'app.notes', record: 2 })).toBe('arrived')
    expect(control('title')).toHaveValue('Note 2')
    expect(control('title')).toBeEnabled()
    await user.click(within(form()!).getByRole('button', { name: 'Cancelar' }))
    expect(await show({ screen: 'app.notes', record: 3, read_only: true })).toBe('arrived')
    expect(control('title')).toHaveValue('Note 3')
    expect(control('title')).toBeDisabled()
    expect(within(form()!).queryByRole('button', { name: 'Guardar' })).toBeNull()
    expect(within(form()!).queryByRole('button', { name: 'Borrar' })).toBeNull()
  })

  it('never on top of an open form: it answers form_open and what was typed stays', async () => {
    const { show, user } = await open()
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    await user.type(control('title'), 'Lo mío')
    for (const target of [{ screen: 'app.tags' }, { screen: 'app.notes', record: 1 }, { view: 'activity' }] as WindowTarget[]) expect(await show(target)).toBe('form_open')
    expect(control('title')).toHaveValue('Lo mío')
    await user.click(within(form()!).getByRole('button', { name: 'Cancelar' }))
    expect(await show({ screen: 'app.tags' })).toBe('arrived')
  })

  it('a screen the person does not have in their menu is not shown', async () => {
    const { show } = await open()
    expect(await show({ screen: 'app.secret' })).toBe('screen_not_shown')
    expect(await show({ screen: 'app.nope' })).toBe('screen_not_shown')
  })

  it('if the record cannot be read it answers window_failed', async () => {
    const { show } = await open()
    expect(await show({ screen: 'app.notes', record: 999 })).toBe('window_failed')
  })
})

describe('the bridge', () => {
  const host = (over: Partial<PersonHost> = {}): PersonHost => ({
    place: { kind: 'screen', route: 'app.a', screen: 'app.a' }, navigate: () => {}, menu: new Set(['app.a', 'app.b']),
    canShow: () => true, isOwnView: () => false, viewRoute: (v) => (v === 'activity' ? 'base:activity' : null), ...over,
  })

  it('a command while another arrives is window_busy; if the person goes elsewhere, show_discarded; without arriving in time, window_failed', async () => {
    vi.useFakeTimers()
    try {
      const bridge = new PersonBridge()
      const h = host()
      bridge.setHost(h)
      const first = bridge.go({ screen: 'app.b' })
      expect(await bridge.go({ screen: 'app.a' })).toBe('window_busy')
      bridge.setHost({ ...h, place: { kind: 'screen', route: 'app.c', screen: 'app.c' } })
      bridge.placeChanged()
      expect(await first).toBe('show_discarded')
      bridge.setHost(h)
      const late = bridge.go({ screen: 'app.b' })
      vi.advanceTimersByTime(10_000)
      expect(await late).toBe('window_failed')
      expect(await bridge.go({ view: 'home' })).toBe('view_not_available')
      expect(await new PersonBridge().go({ screen: 'app.a' })).toBe('window_failed')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a custom view is fulfilled when painted and accepts neither filters nor records', async () => {
    const bridge = new PersonBridge()
    const h = host({ isOwnView: () => true })
    bridge.setHost(h)
    expect(await bridge.go({ screen: 'app.b', record: 1 })).toBe('window_failed')
    const going = bridge.go({ screen: 'app.b' })
    bridge.setHost({ ...h, place: { kind: 'own_view', route: 'app.b', screen: 'app.b' } })
    bridge.placeChanged()
    expect(await going).toBe('arrived')
  })

  it('the contract filter is split between the bar and what goes as is', () => {
    const base = (name: string) => ({ status: 'choice', priority: 'integer', parent: 'relation' } as Record<string, 'choice' | 'integer' | 'relation'>)[name]
    const out = splitFilter(
      [{ field: 'status', op: 'eq', value: 'open' }, { field: 'priority', op: 'between', value: 1, value2: 3 }, { field: 'parent', op: 'eq', value: 5 }, { field: 'created_at', op: 'gte', value: '2026-01-01' }, { all: [] }],
      base,
    )
    expect(out.drafts.map((d) => [d.field, d.op, d.value, d.value2])).toEqual([['status', 'eq', 'open', ''], ['priority', 'between', '1', '3']])
    expect(out.rest).toEqual([{ field: 'parent', op: 'eq', value: 5 }, { field: 'created_at', op: 'gte', value: '2026-01-01' }, { all: [] }])
    expect(describeFilter({ all: [{ field: 'a', op: 'eq', value: 1 }, { field: 'b', op: 'empty' }] }, (f) => f.toUpperCase(), (k) => k)).toBe('(A op.eq 1 filter.and B op.empty)')
  })
})

describe('what the person has on screen', () => {
  it('says the screen, the filters and the rows in view as text', async () => {
    const { see } = await open()
    const view = await see()
    expect(view.place).toEqual({ kind: 'list', screen: 'app.notes', title: 'Notas' })
    expect(view.form).toBeNull()
    expect(view.list!.columns.slice(1, 3)).toEqual([{ name: 'title', label: 'Título' }, { name: 'status', label: 'Estado' }])
    expect(view.list!.rows.map((r) => r[1])).toEqual(['Note 3', 'Note 2', 'Note 1'])
    expect(view.list).toMatchObject({ total: 3, offset: 0 })
    expect(view.cut).toBe(false)
  })

  it('the form as seen, with what changed and its errors, and the list below', async () => {
    const { see, user, show } = await open()
    await show({ screen: 'app.notes', record: 1 })
    await user.clear(control('title'))
    await user.selectOptions(control('status'), 'done')
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(field('title').querySelector('.field-error')).not.toBeNull())
    const view = await see()
    expect(view.place).toMatchObject({ kind: 'form', screen: 'app.notes' })
    expect(view.form).toMatchObject({ screen: 'app.notes', record: 1, read_only: false, proposal: null })
    const of = (name: string) => view.form!.fields.find((f) => f.name === name)!
    expect(of('title')).toMatchObject({ label: 'Título', value: '', changed: true })
    expect(of('title').error).not.toBeNull()
    expect(of('status')).toMatchObject({ value: 'done', changed: true, error: null })
    expect(of('pinned')).toMatchObject({ value: 'No', changed: false })
    expect(view.list!.total).toBe(3)
    // The field's error already goes in its field: the form's goes in the notices.
    expect(view.notices.map((n) => n.kind)).toContain('error')
  })

  it('what the engine withholds is not there: neither its column nor its field', async () => {
    const { see, show } = await open({ before: (fake) => fake.deny('field:app.notes.cost') })
    expect((await see()).list!.columns.map((c) => c.name)).not.toContain('cost')
    await show({ screen: 'app.notes', record: 1 })
    const view = await see()
    expect(view.form!.fields.map((f) => f.name)).not.toContain('cost')
    expect(JSON.stringify(view)).not.toContain('1.00')
  })

  it('trims to the caps and says so: cells of 200, notices of 10', async () => {
    const { see } = await open({ before: (fake) => void fake.insert('notes', { title: 'x'.repeat(300), status: 'open' }) })
    const view = await see()
    expect(view.list!.rows[0]![1]).toHaveLength(200)
    expect(view.cut).toBe(true)
    const box = document.createElement('div')
    box.innerHTML = '<p role="alert">a</p>'.repeat(12) + '<div data-own-view><p role="alert">de la app</p></div>'
    const cutter = new Cutter()
    const notices = noticesInSight(box, cutter)
    expect([notices.length, cutter.cut]).toEqual([10, true])
    box.innerHTML = '<div role="status">uno <button>Cerrar</button><p role="alert">dos</p></div><div data-own-view><p role="alert">x</p></div>'
    expect(noticesInSight(box, new Cutter())).toEqual([{ kind: 'notice', text: 'uno dos' }])
  })
})

describe('a files field in what the AI sees', () => {
  it('says the names of those it carries, without their notices, their size or the capture controls', () => {
    const box = document.createElement('div')
    const item = (name: string, kind = 'file-item') => `<li class="${kind}"><span class="file-facts"><bdi class="file-name">${name}</bdi><bdi>617 kB</bdi></span><span class="muted">Subido</span></li>`
    box.innerHTML = `<div class="file-editor"><ul class="file-list">${item('a.jpg')}${item('fuera.jpg', 'file-item removed')}${item('b.jpg')}</ul><p>2 de 3</p><select><option selected>Cámara</option></select></div>`
    expect(fieldText(box, { yes: 'Sí', no: 'No' })).toBe('a.jpg, b.jpg')
    box.innerHTML = '<div class="file-editor"><p>Sin archivos</p></div>'
    expect(fieldText(box, { yes: 'Sí', no: 'No' })).toBe('')
  })
})

describe('AI proposals', () => {
  const propose = (fake: FakeEngine, values: Record<string, unknown>, over = {}) => act(async () => fake.ai.propose({ screen: 'app.notes', values: values as never, ...over }))

  it('it is announced, reviewed in the filled and marked form, and on saving it goes with its header', async () => {
    const { fake, user, see } = await open()
    const p = await propose(fake, { title: 'Pagar luz', priority: 4 })
    const notice = await screen.findByRole('status', { name: 'Propuestas de tu IA' })
    expect(notice).toHaveTextContent('Notas: registro nuevo')
    expect(notice).toHaveTextContent('my-ai')
    expect(writes(fake)).toEqual([])
    await user.click(within(notice).getByRole('button', { name: 'Revisar' }))
    await waitFor(() => expect(form()).not.toBeNull())
    await waitFor(() => expect(control('title')).not.toBeNull())
    expect(control('title')).toHaveValue('Pagar luz')
    expect(form()).toHaveTextContent('Propuesto por tu IA (my-ai). Nada se guarda hasta que tú lo guardes.')
    expect([mark('title'), mark('priority'), mark('status')]).toEqual(['proposed', 'proposed', null])
    expect((await see()).form).toMatchObject({ record: null, proposal: p.id })
    // The person corrects: it is marked, and can go back to the AI value.
    await user.clear(control('title'))
    await user.type(control('title'), 'Pagar agua')
    expect(mark('title')).toBe('corrected')
    await user.click(within(field('title')).getByRole('button', { name: 'Usar lo de tu IA' }))
    expect(control('title')).toHaveValue('Pagar luz')
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(fake.ai.saved).toEqual([p.id]))
    expect(writes(fake)).toHaveLength(1)
    expect(writes(fake)[0]!.headers.get('VillApps-Proposal')).toBe(p.id)
    expect((writes(fake)[0]!.body as { values: unknown }).values).toMatchObject({ title: 'Pagar luz', priority: 4 })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Propuestas de tu IA' })).toBeNull())
  })

  it('of a record that changed: what changed keeps its current value and offers the AI one; what is equal is said', async () => {
    const { fake, user, show } = await open()
    const p = await propose(fake, { title: 'De la IA', status: 'open', priority: 5 }, { record: 1, before: { title: 'Antes', priority: 1 }, changed: [{ field: 'title', current: 'Note 1' }], same: ['status'] })
    expect(await show({ screen: 'app.notes', record: 1, proposal: p.id })).toBe('arrived')
    expect(control('title')).toHaveValue('Note 1')
    expect([mark('title'), mark('status'), mark('priority')]).toEqual(['changed', 'same', 'proposed'])
    expect(field('title')).toHaveTextContent('Tu IA propuso: De la IA')
    await user.click(within(field('title')).getByRole('button', { name: 'Usar lo de tu IA' }))
    expect(mark('title')).toBe('proposed')
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(fake.ai.saved).toEqual([p.id]))
    // Only what changes: what is equal does not travel.
    expect((writes(fake)[0]!.body as { values: unknown }).values).toEqual({ title: 'De la IA', priority: 5 })
  })

  it('reviewing the one that is already open does not ask to close anything', async () => {
    const { fake, user, show } = await open()
    const p = await propose(fake, { title: 'Pagar luz' })
    expect(await show({ screen: 'app.notes', proposal: p.id })).toBe('arrived')
    const notice = screen.getByRole('status', { name: 'Propuestas de tu IA' })
    await user.click(within(notice).getByRole('button', { name: 'Revisar' }))
    expect(notice).not.toHaveTextContent('Termina o cierra')
    expect(control('title')).toHaveValue('Pagar luz')
  })

  it('with a form open it does not navigate: it says so and what was typed stays', async () => {
    const { fake, user } = await open()
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    await user.type(control('title'), 'Lo mío')
    await propose(fake, { title: 'De la IA' })
    const notice = await screen.findByRole('status', { name: 'Propuestas de tu IA' })
    await user.click(within(notice).getByRole('button', { name: 'Revisar' }))
    expect(await within(notice).findByText(/Termina o cierra el formulario abierto/)).toBeInTheDocument()
    expect(control('title')).toHaveValue('Lo mío')
  })

  it('if the proposal goes away while saving, it is saved as the person\'s, without the header', async () => {
    const { fake, user, show } = await open()
    const p = await propose(fake, { title: 'De la IA' })
    expect(await show({ screen: 'app.notes', proposal: p.id })).toBe('arrived')
    // The engine no longer has it and the page does not know it yet.
    fake.ai.proposals = []
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(writes(fake)).toHaveLength(2))
    expect(writes(fake).map((r) => r.headers.get('VillApps-Proposal'))).toEqual([p.id, null])
    await waitFor(() => expect(form()).toBeNull())
    expect(fake.tables.notes!.at(-1)!.title).toBe('De la IA')
  })

  it('if it is withdrawn with the form open, the form stays, says so and saves without a header', async () => {
    const { fake, user, show } = await open()
    const p = await propose(fake, { title: 'De la IA' })
    await show({ screen: 'app.notes', proposal: p.id })
    await act(async () => fake.ai.withdraw(p.id))
    await waitFor(() => expect(form()).toHaveTextContent('La propuesta ya no está. Si guardas, se guarda como tuyo.'))
    expect(control('title')).toHaveValue('De la IA')
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(writes(fake)).toHaveLength(1))
    expect(writes(fake)[0]!.headers.get('VillApps-Proposal')).toBeNull()
  })

  it('an old list that arrives late, or that could not be read, does not count the proposal that was just opened as gone', async () => {
    let proposals: typeof fetch | null = null
    const { fake, show, user } = await open({ before: (fake) => intercept(fake, (i, init, real) => (proposals && String(i).endsWith('/proposals') ? proposals(i, init) : real(i, init))) })
    // The list read when the notice arrives answers, late, with what was there before the proposal.
    let late!: () => void
    const held = new Promise<void>((resolve) => (late = resolve))
    let reads = 0
    proposals = async () => {
      reads += 1
      if (reads > 1) return new Response(JSON.stringify({ error: { code: 'internal_error', message: 'no', details: [] } }), { status: 500, headers: { 'Content-Type': 'application/json' } })
      await held
      return new Response(JSON.stringify({ proposals: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    const p = await propose(fake, { title: 'De la IA' })
    expect(await show({ screen: 'app.notes', proposal: p.id })).toBe('arrived')
    await act(async () => late())
    await waitFor(() => expect(reads).toBe(2))
    expect(form()).not.toHaveTextContent('La propuesta ya no está')
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(writes(fake)).toHaveLength(1))
    expect(writes(fake)[0]!.headers.get('VillApps-Proposal')).toBe(p.id)
  })

  it('if the response to saving a proposal is lost, saving again does not create another record', async () => {
    let lost = false
    const { fake, show, user } = await open({
      before: (fake) =>
        intercept(fake, async (i, init, real) => {
          const response = await real(i, init)
          if (lost || init?.method !== 'POST' || !String(i).endsWith('/records')) return response
          lost = true
          throw new TypeError('Failed to fetch')
        }),
    })
    const p = await propose(fake, { title: 'De la IA' })
    await show({ screen: 'app.notes', proposal: p.id })
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await within(form()!).findByRole('alert')
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(form()).toBeNull())
    expect(fake.tables.notes!.filter((r) => r.title === 'De la IA')).toHaveLength(1)
  })

  it('an engine rejection leaves the form as it was, with the proposal', async () => {
    const { fake, user, show } = await open()
    const p = await propose(fake, { title: 'x'.repeat(60) })
    await show({ screen: 'app.notes', proposal: p.id })
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(field('title').querySelector('.field-error')).not.toBeNull())
    expect(fake.ai.saved).toEqual([])
    expect(mark('title')).toBe('proposed')
  })

  it('it is discarded from the notice or from the form; one that changes nothing is discarded on saving and says so', async () => {
    const { fake, user, show } = await open()
    const a = await propose(fake, { title: 'a' })
    const notice = await screen.findByRole('status', { name: 'Propuestas de tu IA' })
    await user.click(within(notice).getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(fake.ai.discarded).toEqual([a.id]))
    const b = await propose(fake, { title: 'b' })
    await show({ screen: 'app.notes', proposal: b.id })
    await user.click(within(form()!).getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(form()).toBeNull())
    expect(fake.ai.discarded).toEqual([a.id, b.id])
    const c = await propose(fake, { status: 'open' }, { record: 1, same: ['status'] })
    await show({ screen: 'app.notes', record: 1, proposal: c.id })
    await user.click(within(form()!).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('La propuesta no cambia nada: el registro ya está así.')).toBeInTheDocument()
    expect(fake.ai.discarded).toEqual([a.id, b.id, c.id])
    expect(writes(fake)).toEqual([])
  })

  it('a proposal that is no longer there when opened says so and opens nothing', async () => {
    const { fake, show } = await open()
    const p = await propose(fake, { title: 'a' })
    fake.ai.proposals = []
    expect(await show({ screen: 'app.notes', proposal: p.id })).toBe('window_failed')
    expect(screen.getByText(/No se pudo abrir la propuesta/)).toBeInTheDocument()
    expect(form()).toBeNull()
  })
})

describe('the command stream on the page', () => {
  it('if the engine restarts, the page becomes the window again without the person doing anything', async () => {
    const { fake } = await open()
    const first = fake.ai.windows.length
    act(() => fake.dropStreams())
    await waitFor(() => expect(fake.ai.windows.length).toBeGreaterThan(first), { timeout: 5000 })
    await waitFor(() => expect(fake.ai.connected).toBe(true))
    expect((await fake.ai.see()).result).toBe('seen')
  })

  it('without the capability it does not open, and on closing the page it closes', async () => {
    const fake = new FakeEngine()
    fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.x', ref: 'screen:app.x', definition: { kind: 'screen', id: 'app.x', title: 'X', table: 'x', fields: [], list: { columns: ['id'] } } as never }))
    renderApp(fake)
    await screen.findByRole('table')
    expect(fake.requests.some((r) => /window|proposals/.test(r.path))).toBe(false)
    const other = await open()
    other.view.unmount()
    await waitFor(() => expect(other.fake.ai.connected).toBe(false))
  })
})
