import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineError, keepingRule, type ScreenDefinition, type ScreenKeeping, type VillappsWindow, type WindowAnswer } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { atomEntry, defaultAtoms } from '../../../testing/fixtures'
import { renderApp } from '../../../testing/render'
import { EngineProvider, indexAtoms } from '../engine/EngineContext'
import { I18nProvider } from '../i18n/I18n'
import { Corrections } from './Corrections'
import { correctionScreens } from './correctionScreens'

// The cell of an app's own type (`app.own`): each test says what it paints.
const own = vi.hoisted(() => ({ cell: (): ReactNode => null }))
vi.mock('../fieldTypeSources', async (importOriginal) => {
  const real = await importOriginal<typeof import('../fieldTypeSources')>()
  return { ...real, cellLoaders: { ...real.cellLoaders, '/x/app/field-types/own/Cell.tsx': async () => ({ default: () => own.cell() }) } }
})

const KEEPING: ScreenKeeping = { freeze: { field: 'status', values: ['done'] }, delete: 'retire', retain: { years: 5 }, log: ['read', 'print'] }

/** The addenda: a screen with a relation to the notes (the list does not carry the relation among its columns). */
const ADDENDA = {
  kind: 'screen',
  id: 'app.addenda',
  title: { en: 'Addenda', es: 'Adendas' },
  table: 'addenda',
  fields: [
    { name: 'text', label: { en: 'Text', es: 'Texto' }, type: 'text', required: true },
    { name: 'note', label: { en: 'Note', es: 'Nota' }, type: 'relation', required: true, relation: { screen: 'app.notes', display: ['title'] } },
  ],
  list: { columns: ['id', 'text'] },
}

function clinic(options: { keeping?: ScreenKeeping; addenda?: boolean } = {}): FakeEngine {
  const fake = new FakeEngine()
  const notes = fake.entry('app.notes')
  notes.definition = { ...(notes.definition as unknown as ScreenDefinition), keeping: options.keeping ?? KEEPING } as never
  if (options.addenda !== false) {
    fake.atoms = [...fake.atoms, atomEntry({ kind: 'screen', id: 'app.addenda', ref: 'screen:app.addenda', definition: ADDENDA as never })]
  }
  fake.insert('notes', { title: 'Frozen note', status: 'done', cost: '10.00', pinned: false })
  fake.insert('notes', { title: 'Open note', status: 'open', pinned: false })
  fake.insert('notes', { title: 'Another frozen note', status: 'done', pinned: false })
  return fake
}

/** The notes screen with one more field, of an own type whose cell is only painted when printing. */
function withOwnField(fake: FakeEngine): FakeEngine {
  fake.atoms = [...fake.atoms, atomEntry({ kind: 'field-type', id: 'app.own', ref: 'field-type:app.own' as never, definition: { kind: 'field-type', id: 'app.own', title: 'Own', base: 'text' } as never })]
  const notes = fake.entry('app.notes')
  const definition = notes.definition as unknown as ScreenDefinition
  notes.definition = { ...definition, fields: [...definition.fields!, { name: 'own', label: 'Own', type: 'app.own' }] } as never
  return fake
}

async function open(fake: FakeEngine, title: string, language = 'en') {
  const user = userEvent.setup()
  renderApp(fake, { language })
  await user.click(await screen.findByRole('button', { name: title }))
  return user
}

const form = () => screen.getByRole('form', { name: /^Notes/ })

describe('frozen record (the page)', () => {
  it('the form comes out locked with its reason, since when and until when, with no saving or deleting', async () => {
    const fake = clinic()
    await open(fake, 'Frozen note')
    const notice = await screen.findByRole('note')
    expect(notice).toHaveTextContent('This record is frozen')
    expect(notice).toHaveTextContent(new Date('2026-11-22T11:00:00Z').toLocaleString('en'))
    expect(notice).toHaveTextContent(`It is kept until ${new Date('2031-11-22T11:00:00Z').toLocaleString('en')}.`)
    expect(notice).toHaveTextContent('To correct it, add a correction.')
    expect(await within(form()).findByLabelText(/^Title/)).toBeDisabled()
    expect(within(form()).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(within(form()).queryByRole('button', { name: /Delete|Retire/ })).toBeNull()
  })

  it('its files are seen and cannot be added or removed; one from a detail that it withdraws says it was withdrawn', async () => {
    const fake = clinic({ addenda: false })
    const notes = fake.entry('app.notes')
    const definition = notes.definition as unknown as ScreenDefinition
    notes.definition = { ...definition, fields: [...definition.fields!, { name: 'pics', label: 'Pics', type: 'photo', max_count: 3 }], details: [{ screen: 'app.addenda', by: 'note' }] } as never
    fake.atoms = [...fake.atoms, atomEntry({ kind: 'screen', id: 'app.addenda', ref: 'screen:app.addenda', definition: { ...ADDENDA, keeping: { delete: 'retire' } } as never })]
    const row = fake.tables.notes!.find((r) => r.title === 'Frozen note')!
    row.pics = [{ id: '0b7c1f2e-3a1d-4c58-9e21-7d2f1a6b9c01', name: 'door.jpg', type: 'image/jpeg', size: 10, seconds: null, thumbnail: false }]
    fake.insert('addenda', { text: 'Extra', note: row.id })
    const user = await open(fake, 'Frozen note')
    expect(await screen.findByText('This record is frozen')).toBeInTheDocument()
    expect((await within(form()).findAllByText(/door\.jpg/)).length).toBeGreaterThan(0)
    expect(form().querySelector('input[type=file]')).toBeNull()
    for (const button of within(form()).queryAllByRole('button', { name: /add|remove|camera|take/i })) expect(button).toBeDisabled()

    await user.click(await screen.findByRole('button', { name: 'Extra' }))
    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    await user.click(screen.getByRole('button', { name: 'Yes, retire' }))
    expect(await screen.findByText('Record #1 retired.')).toBeInTheDocument()
  })

  it('in Arabic the notice comes out in Arabic and right to left', async () => {
    await open(clinic(), 'Frozen note', 'ar')
    expect(await screen.findByRole('note')).toHaveTextContent('هذا السجل مجمَّد')
    expect(document.documentElement.dir).toBe('rtl')
  })

  it('one that is not frozen is edited as always, with no notice or corrections', async () => {
    const fake = clinic()
    await open(fake, 'Open note')
    expect(await screen.findByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Corrections' })).toBeNull()
  })

  it('if someone froze it while it was open, saving says no and the form stays locked', async () => {
    const fake = clinic()
    const user = await open(fake, 'Open note')
    await user.type(await screen.findByLabelText(/^Title/), ' edited')
    fake.tables.notes!.find((r) => r.title === 'Open note')!.status = 'done'
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('note')).toHaveTextContent('This record is frozen')
    await waitFor(() => expect(within(form()).getByLabelText(/^Title/)).toBeDisabled())
    expect(fake.tables.notes!.find((r) => r.id === 2)!.title).toBe('Open note')
  })

  it('with no deadline it says so, and without a corrections screen it says what is missing', async () => {
    const fake = clinic({ keeping: { freeze: KEEPING.freeze }, addenda: false })
    await open(fake, 'Frozen note', 'es')
    const notice = await screen.findByRole('note')
    expect(notice).toHaveTextContent('Se conserva sin fecha de fin.')
    expect(notice).toHaveTextContent('la app necesita una pantalla de correcciones')
    expect(screen.queryByRole('button', { name: 'Agregar corrección' })).toBeNull()
  })

  it('a screen without keeping does not change: delete is called delete and there is no print', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Plain', status: 'done', pinned: false })
    await open(fake, 'Plain')
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull()
  })

  it('keepingRule gives the rule of a rejection', () => {
    const rejected = new EngineError(409, 'conflict', 'frozen', [{ rule: 'record_frozen', message: 'frozen' }])
    expect(keepingRule(rejected)).toBe('record_frozen')
    expect(keepingRule(new EngineError(409, 'conflict', 'other', [{ rule: 'stale', message: 'x' }]))).toBeNull()
    expect(keepingRule(new Error('x'))).toBeNull()
  })
})

describe('correcting with an addendum', () => {
  it('lists next to the note those that point to it, asking only for its own', async () => {
    const fake = clinic()
    fake.insert('addenda', { text: 'The dose is 5 mg', note: 1 })
    fake.insert('addenda', { text: 'Of another note', note: 3 })
    await open(fake, 'Frozen note')
    const section = await screen.findByRole('region', { name: 'Corrections' })
    expect(await within(section).findByText('The dose is 5 mg')).toBeInTheDocument()
    expect(within(section).queryByText('Of another note')).toBeNull()
    const asked = fake.requests.filter((r) => r.path.endsWith('/screens/app.addenda/records'))
    expect(asked.length).toBeGreaterThan(0)
    for (const r of asked) expect(JSON.parse(r.query.get('filter')!)).toEqual([{ field: 'note', op: 'eq', value: 1 }])
  })

  it('adding a correction creates a new linked record and the note does not change', async () => {
    const fake = clinic()
    const before = structuredClone(fake.tables.notes![0])
    const user = await open(fake, 'Frozen note')
    const section = await screen.findByRole('region', { name: 'Corrections' })
    expect(await within(section).findByText('None yet.')).toBeInTheDocument()
    await user.click(within(section).getByRole('button', { name: 'Add correction' }))
    expect(within(section).getByText('Corrects Notes · #1')).toBeInTheDocument()
    // What it corrects is already set: it is neither chosen nor can it be changed.
    expect(within(section).queryByLabelText(/^Note/)).toBeNull()
    await user.type(within(section).getByLabelText(/^Text/), 'The dose is 5 mg')
    await user.click(within(section).getByRole('button', { name: 'Save' }))
    expect(await within(section).findByText('Correction #1 saved.')).toBeInTheDocument()
    expect(await within(section).findByText('The dose is 5 mg')).toBeInTheDocument()
    expect(fake.tables.addenda![0]).toMatchObject({ text: 'The dose is 5 mg', note: 1 })
    expect(fake.tables.notes![0]).toEqual(before)
    expect(fake.auditLog.map((e) => [e.screen, e.action])).toEqual([['app.addenda', 'create']])
  })

  it('a correction made from outside (the AI) appears on its own', async () => {
    const fake = clinic()
    await open(fake, 'Frozen note')
    const section = await screen.findByRole('region', { name: 'Corrections' })
    await within(section).findByText('None yet.')
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => {
      fake.insert('addenda', { text: 'From the AI', note: 1 })
      fake.notify({ tables: ['addenda'] })
    })
    expect(await within(section).findByText('From the AI')).toBeInTheDocument()
  })

  it('without permission to create there they are seen and adding is not offered', async () => {
    const fake = clinic()
    fake.insert('addenda', { text: 'Seen', note: 1 })
    fake.deny('action:app.addenda.create', { notify: false })
    await open(fake, 'Frozen note')
    const section = await screen.findByRole('region', { name: 'Corrections' })
    expect(await within(section).findByText('Seen')).toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: 'Add correction' })).toBeNull()
    // The notice does not ask for what cannot be done: it says the permission is missing.
    expect(screen.getByRole('note')).toHaveTextContent('this page is not allowed to add one')
    expect(screen.getByRole('note')).not.toHaveTextContent('To correct it, add a correction.')
  })

  it('on changing record it resets: what was being added does not stay linked to the other', async () => {
    const fake = clinic()
    fake.insert('addenda', { text: 'Of the first note', note: 1 })
    let show = (_: number) => {}
    function OwnView() {
      const [id, setId] = useState(1)
      show = setId
      return <Corrections entry={fake.entry('app.notes')} recordId={id} />
    }
    const user = userEvent.setup()
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <I18nProvider language="en" appLanguage="en">
          <OwnView />
        </I18nProvider>
      </EngineProvider>,
    )
    const section = await screen.findByRole('region', { name: 'Corrections' })
    await within(section).findByText('Of the first note')
    await user.click(within(section).getByRole('button', { name: 'Add correction' }))
    await user.type(within(section).getByLabelText(/^Text/), 'Half written')
    act(() => show(3))
    // Neither the half-filled form nor what was read of the other record stays.
    expect(within(section).queryByText('Of the first note')).toBeNull()
    expect(within(section).queryByLabelText(/^Text/)).toBeNull()
    await user.click(within(section).getByRole('button', { name: 'Add correction' }))
    expect(within(section).getByText('Corrects Notes · #3')).toBeInTheDocument()
    await user.type(within(section).getByLabelText(/^Text/), 'For the third')
    await user.click(within(section).getByRole('button', { name: 'Save' }))
    expect(await within(section).findByText('For the third')).toBeInTheDocument()
    expect(fake.tables.addenda!.map((r) => [r.text, r.note])).toEqual([['Of the first note', 1], ['For the third', 3]])
  })

  it('the granted screens with a relation to the note count (also by its former name), not itself', () => {
    const notes = atomEntry({ kind: 'screen', id: 'app.notas', ref: 'screen:app.notas', definition: { kind: 'screen', id: 'app.notas', aliases: ['app.notes'], title: 'N', table: 'n', fields: [{ name: 'parent', label: 'P', type: 'relation', relation: { screen: 'app.notas', display: ['id'] } }], list: { columns: ['id'] } } as never })
    const addenda = atomEntry({ kind: 'screen', id: 'app.addenda', ref: 'screen:app.addenda', definition: ADDENDA as never })
    const hidden = atomEntry({ kind: 'screen', id: 'app.hidden', ref: 'screen:app.hidden', granted: false, definition: { ...ADDENDA, id: 'app.hidden' } as never })
    const index = indexAtoms([...defaultAtoms().filter((a) => a.id !== 'app.notes'), notes, addenda, hidden])
    expect(correctionScreens(index, notes, () => false).map((c) => [c.entry.id, c.field.name])).toEqual([['app.addenda', 'note']])
    expect(correctionScreens(index, notes, (s, f) => s === 'app.addenda' && f === 'note')).toEqual([])
  })
})

describe('retire (the page)', () => {
  it('where the screen retires, the button and the notice say retire', async () => {
    const fake = clinic()
    const user = await open(fake, 'Open note')
    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    expect(screen.getByText(/it is kept and can no longer be edited/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Yes, retire' }))
    expect(await screen.findByText('Record #2 retired.')).toBeInTheDocument()
    expect(fake.retired.notes!.map((r) => r.id)).toEqual([2])
    expect(fake.auditLog.at(-1)).toMatchObject({ action: 'retire', record: 2 })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Open note' })).toBeNull())
  })
})

describe('print (the page)', () => {
  let printed: string[]
  let opens: boolean
  beforeEach(() => {
    printed = []
    opens = true
    vi.spyOn(window, 'print').mockImplementation(() => {
      printed.push(document.querySelector('.print-sheet')?.textContent ?? '(nada)')
      expect(document.body).toHaveClass('printing-records')
      // A window that knows how to print announces it at the start.
      if (opens) window.dispatchEvent(new Event('beforeprint'))
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** Injected clock: the print waits are advanced, never slept. */
  async function frozenClock() {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    return userEvent.setup({ advanceTimers: (ms) => void vi.advanceTimersByTime(ms) })
  }

  it('asks the engine for the records, prints what it returned and removes the sheet when done', async () => {
    const fake = clinic()
    const user = await open(fake, 'Frozen note')
    await screen.findByRole('note')
    // What the page had on screen is no longer current: what the engine returns when printing comes out.
    fake.tables.notes![0]!.title = 'As the engine has it'
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(1))
    expect(printed[0]).toContain('As the engine has it')
    expect(printed[0]).toContain('Notes · #1')
    expect(printed[0]).toContain('It froze on')
    expect(fake.prints).toEqual([{ screen: 'app.notes', records: [1] }])
    expect(fake.auditLog.at(-1)).toMatchObject({ action: 'print', screen: 'app.notes', record: 1 })
    act(() => void window.dispatchEvent(new Event('afterprint')))
    await waitFor(() => expect(document.querySelector('.print-sheet')).toBeNull())
    expect(document.body).not.toHaveClass('printing-records')
    // Each print is requested and noted anew.
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(2))
    expect(fake.prints).toHaveLength(2)
  })

  it('waits for each cell to load its code: no ellipsis comes out on paper', async () => {
    const fake = clinic()
    // A type the list does not paint: its cell is only loaded when printing.
    fake.tables.notes![0]!.remind_at = '2026-12-01T15:00:00Z'
    const user = await open(fake, 'Frozen note')
    await screen.findByRole('note')
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(1))
    expect(printed[0]).not.toContain('…')
    expect(printed[0]).toContain('Remind at')
  })

  it('if the engine could not note it, it prints nothing and says so', async () => {
    const fake = clinic()
    fake.readLogDown = true
    const user = await open(fake, 'Frozen note')
    await screen.findByRole('note')
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The activity log could not be written, so nothing was printed.')
    expect(printed).toEqual([])
    expect(document.querySelector('.print-sheet')).toBeNull()
  })

  it('if the window does not open the print, it removes the sheet and says it did not print and that it was noted', async () => {
    opens = false
    const fake = clinic()
    await open(fake, 'Frozen note')
    await screen.findByRole('note')
    const user = await frozenClock()
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(1))
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => void vi.advanceTimersByTime(3_000))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This window could not print: nothing came out on paper.')
    expect(alert).toHaveTextContent('The activity log already noted it as a print.')
    expect(document.querySelector('.print-sheet')).toBeNull()
    expect(document.body).not.toHaveClass('printing-records')
    expect(screen.getByRole('button', { name: 'Print' })).toBeEnabled()
  })

  it('a window that announces late, within the deadline, prints without a notice and waits for it to finish', async () => {
    opens = false
    const fake = clinic()
    await open(fake, 'Frozen note')
    await screen.findByRole('note')
    const user = await frozenClock()
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(1))
    act(() => void vi.advanceTimersByTime(1_000))
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    act(() => void vi.advanceTimersByTime(60_000))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelector('.print-sheet')).not.toBeNull()
    act(() => void window.dispatchEvent(new Event('afterprint')))
    expect(document.querySelector('.print-sheet')).toBeNull()
  })

  it('if the sheet does not finish painting, it says so and says it was noted', async () => {
    const fake = withOwnField(clinic())
    await open(fake, 'Frozen note')
    await screen.findByRole('note')
    const user = await frozenClock()
    own.cell = () => <span data-loading="own">…</span>
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(document.querySelector('.print-sheet [data-loading="own"]')).not.toBeNull())
    act(() => void vi.advanceTimersByTime(10_000))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('nothing was printed')
    expect(alert).toHaveTextContent('The activity log already noted it as a print.')
    expect(printed).toEqual([])
  })

  it('a value that could not be shown is said on paper and on screen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = withOwnField(clinic())
    const user = await open(fake, 'Frozen note')
    await screen.findByRole('note')
    own.cell = () => {
      throw new Error('broken cell')
    }
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(1))
    expect(printed[0]).toContain('Values that could not be shown and come out as “!”: 1.')
    expect(screen.getByRole('alert')).toHaveTextContent('Values that could not be shown and come out as “!”: 1.')
  })

  it('a denied field does not come out on paper', async () => {
    const fake = clinic()
    fake.deny('field:app.notes.cost', { notify: false })
    const user = await open(fake, 'Frozen note')
    await screen.findByText('This record is frozen')
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(printed).toHaveLength(1))
    expect(printed[0]).not.toContain('Cost')
    expect(printed[0]).not.toContain('10.00')
  })

  it('a screen that does not note prints does not offer print', async () => {
    const fake = clinic({ keeping: { ...KEEPING, log: ['read'] } })
    await open(fake, 'Frozen note')
    await screen.findByRole('note')
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull()
  })
})

describe('print through the app window (the page)', () => {
  let asked: Array<{ screen: string; options: unknown; sheet: string }>
  let answer: (a?: Partial<WindowAnswer>) => Promise<void>

  beforeEach(() => {
    asked = []
    const print: VillappsWindow['print'] = (id, options) =>
      new Promise((resolve) => {
        expect(document.body).toHaveClass('printing-records')
        asked.push({ screen: id, options, sheet: document.querySelector('.print-sheet')?.textContent ?? '(nada)' })
        answer = (a = {}) => act(async () => resolve({ id: 1, verb: 'print', result: 'done', ...a }))
      })
    const none = () => Promise.reject(new Error('no'))
    window.__VILLAPPS_WINDOW__ = { print, pdf: none, export: none }
    vi.spyOn(window, 'print').mockImplementation(() => {
      throw new Error('window.print() no imprime en una ventana')
    })
  })
  afterEach(() => {
    delete window.__VILLAPPS_WINDOW__
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function ask(fake = clinic(), language = 'en') {
    const user = await open(fake, 'Frozen note', language)
    await screen.findByRole('note')
    await user.click(screen.getByRole('button', { name: language === 'es' ? 'Imprimir' : 'Print' }))
    await waitFor(() => expect(asked).toHaveLength(1))
    return { fake, user }
  }
  const gone = () => {
    expect(document.querySelector('.print-sheet')).toBeNull()
    expect(document.body).not.toHaveClass('printing-records')
    expect(screen.getByRole('button', { name: 'Print' })).toBeEnabled()
  }

  it('asks the engine for the records, and with the sheet already painted asks the window to print that screen', async () => {
    const { fake, user } = await ask()
    expect(asked[0]).toMatchObject({ screen: 'app.notes', options: { orientation: 'portrait' } })
    expect(asked[0]!.sheet).toContain('Notes · #1')
    expect(fake.prints).toEqual([{ screen: 'app.notes', records: [1] }])
    expect(fake.auditLog.at(-1)).toMatchObject({ action: 'print', record: 1 })
    expect(window.print).not.toHaveBeenCalled()
    // While the dialog is open the sheet stays, and no other is requested.
    expect(screen.getByRole('button', { name: 'Preparing…' })).toBeDisabled()
    await answer()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Print' })).toBeEnabled()
    // A window that answers when opening the dialog still needs the sheet: it is removed when the person returns to the
    // page.
    expect(document.querySelector('.print-sheet')).not.toBeNull()
    await user.click(screen.getByRole('note'))
    gone()
  })

  it('does not depend on the browser notices: without beforeprint it waits as long as needed', async () => {
    const { fake } = await ask()
    expect(fake.prints).toHaveLength(1)
    vi.useFakeTimers()
    act(() => void vi.advanceTimersByTime(60_000))
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(document.querySelector('.print-sheet')).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('closing the dialog is not an error: it says it was not printed and that it was noted', async () => {
    await ask()
    await answer({ result: 'cancelled' })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/You closed the dialog: nothing was printed\./)).toHaveTextContent('The activity log already noted it as a print.')
    gone()
  })

  it('without the export permission it says so with the missing atom, and asks for and notes nothing', async () => {
    const fake = clinic()
    fake.deny('action:app.notes.export', { notify: false })
    const user = await open(fake, 'Frozen note')
    await screen.findByRole('note')
    await user.click(screen.getByRole('button', { name: 'Print' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Printing from this window needs the permission to export this screen: nothing was printed.')
    expect(alert.querySelector('[data-atom="action:app.notes.export"]')).not.toBeNull()
    expect(alert).not.toHaveTextContent('could not print')
    expect(asked).toEqual([])
    expect(fake.prints).toEqual([])
    gone()
  })

  it('if the permission was removed in the meantime, the window says no: it is said the same, and that it was already noted', async () => {
    await ask()
    await answer({ result: 'denied', rule: 'denied' })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('needs the permission to export this screen')
    expect(alert).toHaveTextContent('The activity log already noted it as a print.')
    gone()
  })

  it('outside a window the export permission is not needed', async () => {
    delete window.__VILLAPPS_WINDOW__
    vi.mocked(window.print).mockImplementation(() => void window.dispatchEvent(new Event('beforeprint')))
    const fake = clinic()
    fake.deny('action:app.notes.export', { notify: false })
    const user = await open(fake, 'Frozen note')
    await screen.findByRole('note')
    await user.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('if the log could not be written it says that is why nothing was printed', async () => {
    await ask()
    await answer({ result: 'error', rule: 'read_log_unavailable', message: 'The print could not be noted.' })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('The activity log could not be written, so nothing was printed.')
    expect(alert).toHaveTextContent('read_log_unavailable')
    expect(alert).not.toHaveTextContent('already noted')
    gone()
  })

  it.each<[string, Partial<WindowAnswer>, string]>([
    ['busy', { result: 'busy' }, 'The window is busy with another request; wait until it ends.'],
    ['in the background', { result: 'error', rule: 'background' }, 'VillApps is running in the background'],
    ['that does not answer', { result: 'error', rule: 'no_answer' }, 'The window did not answer; try again.'],
    ['that could not', { result: 'error', rule: 'print_failed', message: 'The printer is gone.' }, 'The printer is gone.'],
    ['with a rejection that is not the permission', { result: 'denied', rule: 'not_found', message: 'There is no such screen.' }, 'There is no such screen.'],
  ])('a window %s says it in its own words', async (_what, given, text) => {
    await ask()
    await answer(given)
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(screen.getByRole('alert')).toHaveTextContent('The activity log already noted it as a print.')
    expect(screen.getByRole('alert')).not.toHaveTextContent('permission')
    gone()
  })
})

describe('confirm-to-freeze change', () => {
  it('says how many records it freezes, without saying it deletes', async () => {
    const fake = clinic()
    renderApp(fake)
    await screen.findByText('3 records')
    await waitFor(() => expect(fake.streams.length).toBeGreaterThan(0))
    act(() => void fake.addPendingChange({ screen: 'app.notes', valuesLost: 0, rowsAffected: 2, freezes: true }))
    const notice = await screen.findByRole('status', { name: 'Changes to confirm' })
    expect(notice).toHaveTextContent('“Notes” now freezes records: this change freezes for good what is already in that state (2 records); nothing is deleted.')
    expect(notice).not.toHaveTextContent('removed')
    expect(within(notice).getByRole('button', { name: 'Review and confirm' })).toBeInTheDocument()
  })
})
