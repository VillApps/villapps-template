import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EngineError, loads, type LoadCounts, type LoadSettings } from '../../../sdk'
import { FakeEngine, type FakeLoadAnswer } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { EngineProvider } from '../engine/EngineContext'
import { LoadsView } from './LoadsView'
import { draftOf, settingsOf } from './settings'

afterEach(cleanup)

const FILE = { name: 'notes.xlsx', origin: 'data' as const, bytes: 2048, modified_at: '2026-11-28T09:00:00Z' }
const counts = (patch: Partial<LoadCounts> = {}): LoadCounts => ({ read: 3, dropped: 0, rejected: 0, omitted: 0, inserted: 3, updated: 0, repeated: 0, removed: 0, ...patch })

function setup(answer: FakeLoadAnswer = {}, mode: 'replace' | 'accumulate' = 'accumulate', before: (fake: FakeEngine) => void = () => undefined) {
  const fake = new FakeEngine()
  before(fake)
  fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode, key: mode === 'accumulate' ? ['title'] : undefined }, { file: FILE, ...answer })
  const user = userEvent.setup()
  render(
    <EngineProvider client={fake.client('en')} appId={fake.appId}>
      <LoadsView pollMs={5} />
    </EngineProvider>,
  )
  return { fake, user }
}
const button = (name: string | RegExp) => screen.findByRole('button', { name })

describe('the loads screen', () => {
  it('it is in the menu only if the app has a granted load', async () => {
    const fake = new FakeEngine()
    renderApp(fake)
    await screen.findByRole('link', { name: /Activity/ })
    expect(screen.queryByRole('link', { name: 'Loads' })).toBeNull()
    act(() => {
      fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE })
      fake.notify({ tables: [], atoms_changed: true })
    })
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Loads' }))
    expect(await screen.findByText('Notes file')).toBeInTheDocument()
  })

  it('test: shows headers, rows, rejections and suggestions, and runs nothing', async () => {
    const { fake, user } = setup({
      preview: {
        file: FILE, sheet: 'Hoja1', headings: ['Title', 'Due'], columns: [{ from: 'Title', to: 'title', type: 'text' }, { from: 'Due', to: 'due', type: 'date' }],
        rows: [{ row: 2, values: ['A', '2026-03-04'] }], rejects: [{ row: 3, cells: [{ column: 'Due', field: 'due', value: '04/03/2026', rule: 'load_date_ambiguous', message: 'Say the format.' }], rule: null, message: null }],
        counts: { read: 2, dropped: 1 }, table_rows: 7, warnings: [{ rule: 'load_rounded', column: 'Cost', message: 'Rounded.', count: 1 }],
        suggestions: [{ column: 'Due', field: 'due', formats: ['dd/mm/yyyy', 'mm/dd/yyyy'], number: null, boolean: null, ambiguous: true, samples: ['04/03/2026'], message: 'Two formats read it.' }],
      },
    })
    await user.click(await button('Try'))
    const panel = within(await screen.findByRole('region', { name: 'What was read' }))
    expect(panel.getByText(/Rows in the file: 2 \(left out.*: 1\).*: 7\./)).toBeInTheDocument()
    expect(panel.getByText('2026-03-04')).toBeInTheDocument()
    expect(panel.getByText('load_date_ambiguous')).toBeInTheDocument()
    expect(panel.getByText(/More than one reading/)).toBeInTheDocument()
    expect(fake.loadRuns).toHaveLength(0)
    // The owner tests a proposed format: it is not saved on its own.
    await user.click(await panel.findByRole('button', { name: 'Try with dd/mm/yyyy' }))
    await waitFor(() => expect(fake.loadPreviews).toHaveLength(2))
    expect(fake.loadPreviews[1]!.input.settings).toEqual({ columns: { due: { formats: ['dd/mm/yyyy'] } } })
    expect(fake.requests.some((r) => r.method === 'PUT')).toBe(false)
    await user.click(await button('Save on this machine'))
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument()
    expect(fake.requests.find((r) => r.method === 'PUT')!.body).toEqual({ columns: { due: { formats: ['dd/mm/yyyy'] } } })
  })

  it('testing a proposed format starts from what is saved on this machine: neither the test nor saving lose it', async () => {
    const saved: LoadSettings = { source: { file_pattern: 'mine*.csv' }, format: { csv: { delimiter: ';' }, number: { decimal: ',' } }, columns: { cost: { from: 'Costo', number: { percent: true } } } }
    const { fake, user } = setup({
      preview: { suggestions: [
        { column: 'Due', field: 'due', formats: ['dd/mm/yyyy'], number: null, boolean: null, ambiguous: false, samples: [], message: 'One format reads it.' },
        { column: 'Costo', field: 'cost', formats: [], number: { decimal: ',', thousands: '.' }, boolean: null, ambiguous: false, samples: [], message: 'Numbers.' },
      ] },
    })
    await fake.client().setLoadSettings(fake.appId, 'app.notes_file', saved)
    await user.click(await button('Try'))
    await user.click(await button('Try with dd/mm/yyyy'))
    await waitFor(() => expect(fake.loadPreviews).toHaveLength(2))
    const tried = { ...saved, columns: { ...saved.columns, due: { formats: ['dd/mm/yyyy'] } } }
    expect(fake.loadPreviews[1]!.input.settings).toEqual(tried)
    await user.click(await button('Try with that number format'))
    await waitFor(() => expect(fake.loadPreviews).toHaveLength(3))
    const both = { ...tried, columns: { ...tried.columns, cost: { from: 'Costo', number: { percent: true, decimal: ',', thousands: '.' } } } }
    expect(fake.loadPreviews[2]!.input.settings).toEqual(both)
    await user.click(await button('Save on this machine'))
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument()
    expect(fake.requests.filter((r) => r.method === 'PUT').at(-1)!.body).toEqual(both)
  })

  it('when someone else\'s run ends, the file the person uploaded stays chosen', async () => {
    // It advances with each read of the run and ends there, before the list says so.
    const { fake, user } = setup({ run: [...Array.from({ length: 60 }, () => ({ state: 'reading' as const })), { state: 'done' as const }] })
    await fake.client().runLoad(fake.appId, 'app.notes_file')
    cleanup()
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <LoadsView pollMs={5} />
      </EngineProvider>,
    )
    expect(await screen.findByText('Reading the file', { selector: 'strong' })).toBeInTheDocument()
    await user.upload(await screen.findByLabelText('Choose a file'), new File(['a'], 'mine.csv'))
    expect(await screen.findByText('mine.csv')).toBeInTheDocument()
    expect(await screen.findByText('Loaded', { selector: 'strong' }, { timeout: 3000 })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load now' })).toBeEnabled())
    expect(screen.getByText('mine.csv')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load now' }))
    await waitFor(() => expect(fake.loadRuns.at(-1)!.input.upload).toBe(fake.loadUploads[0]!.upload))
  })

  it('choosing another file while the own run is going does not delete the one the run uses, and when it ends the new one stays', async () => {
    const { fake, user } = setup({ run: [{ state: 'awaiting_confirmation' }] })
    const pick = await screen.findByLabelText('Choose a file')
    await user.upload(pick, new File(['a'], 'first.csv'))
    await screen.findByText('first.csv')
    await user.click(await button('Load now'))
    expect(await screen.findByText('Waiting for you to confirm', { selector: 'strong' })).toBeInTheDocument()
    expect(await button('Remove')).toBeDisabled()
    await user.upload(screen.getByLabelText('Choose a file'), new File(['b'], 'second.csv'))
    expect(await screen.findByText('second.csv')).toBeInTheDocument()
    expect(fake.requests.some((r) => r.method === 'DELETE')).toBe(false)
    act(() => fake.resolveLoadRun(1, { state: 'done', ended_at: '2026-11-28T10:05:00Z' }))
    expect(await screen.findByText('Loaded', { selector: 'strong' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load now' })).toBeEnabled())
    expect(screen.getByText('second.csv')).toBeInTheDocument()
  })

  it('the own file is released when the run that used it ends, also if the list says so earlier', async () => {
    const { fake, user } = setup({ file: null, run: [{ state: 'awaiting_confirmation' }] })
    await user.upload(await screen.findByLabelText('Choose a file'), new File(['a'], 'first.csv'))
    await screen.findByText('first.csv')
    await user.click(await button('Load now'))
    await screen.findByText('Waiting for you to confirm', { selector: 'strong' })
    act(() => fake.resolveLoadRun(1, { state: 'done', ended_at: '2026-11-28T10:05:00Z' }))
    await waitFor(() => expect(screen.getByText(/There is no file like/)).toBeInTheDocument())
    expect(await button('Load now')).toBeDisabled()
  })

  it('collapsing the card keeps the file and the test; leaving the screen deletes what nobody uses', async () => {
    const { fake, user } = setup({ preview: { headings: ['Title'] } })
    await user.upload(await screen.findByLabelText('Choose a file'), new File(['a'], 'mine.csv'))
    await screen.findByText('mine.csv')
    await user.click(await button('Try'))
    await screen.findByRole('region', { name: 'What was read' })
    await user.click(screen.getByText('Notes file'))
    await user.click(screen.getByText('Notes file'))
    expect(screen.getByText('mine.csv')).toBeInTheDocument()
    expect(screen.getByText(/Headings: Title/)).toBeInTheDocument()
    expect(fake.loadUploads).toHaveLength(1)
    cleanup()
    await waitFor(() => expect(fake.loadUploads).toHaveLength(0))
  })

  it('if someone else runs the load afterwards, the new run is followed', async () => {
    const { fake, user } = setup({ run: [{ state: 'done', counts: counts() }] })
    await user.click(await button('Load now'))
    expect(await screen.findByRole('region', { name: 'Run 1' })).toBeInTheDocument()
    expect(await screen.findByText('Loaded', { selector: 'strong' })).toBeInTheDocument()
    fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE, run: [{ state: 'awaiting_confirmation' }] })
    await fake.client().runLoad(fake.appId, 'app.notes_file')
    act(() => fake.notify({ tables: ['notes'] }))
    expect(await screen.findByRole('region', { name: 'Run 2' })).toBeInTheDocument()
    expect(await screen.findByText('Waiting for you to confirm', { selector: 'strong' })).toBeInTheDocument()
  })

  it('while it is not known what the app brings, it does not say there are no loads', async () => {
    const seen: string[] = []
    const fake = new FakeEngine()
    fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE })
    const watch = new MutationObserver(() => seen.push(document.body.textContent ?? ''))
    watch.observe(document.body, { childList: true, subtree: true, characterData: true })
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <LoadsView />
      </EngineProvider>,
    )
    expect(document.body.textContent).not.toContain('no loads')
    await screen.findByText('Notes file')
    watch.disconnect()
    expect(seen.filter((text) => text.includes('There are no loads'))).toEqual([])
  })

  it('expired or with no place it is seen, uploaded and tested, not run, and the reason is the license\'s', async () => {
    const texts = { license_read_only: 'The license is not in force', license_no_seat: 'You have no seat in the license' }
    for (const [rule, text] of Object.entries(texts)) {
      const { fake, user } = setup({}, 'accumulate', (f) => f.setLicense({}))
      act(() => fake.deny('load:app.notes_file', { rule }))
      await waitFor(() => expect(document.querySelector(`[data-license-block="${rule}"]`)).toHaveTextContent(text))
      expect(screen.queryByText('You cannot run it. Missing:')).toBeNull()
      await user.upload(await screen.findByLabelText('Choose a file'), new File(['a'], 'mine.csv'))
      await screen.findByText('mine.csv')
      expect(await button('Load now')).toBeDisabled()
      await user.click(await button('Try'))
      await waitFor(() => expect(fake.loadPreviews.at(-1)!.input.upload).toBe(fake.loadUploads[0]!.upload))
      expect(fake.loadRuns).toHaveLength(0)
      // On paying, in the same screen.
      act(() => fake.allow('load:app.notes_file'))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Load now' })).toBeEnabled())
      expect(document.querySelector('[data-license-block]')).toBeNull()
      cleanup()
    }
  })

  it('with the license expired the loads stay in the menu; outside the plan, they do not', async () => {
    const fake = new FakeEngine()
    fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE })
    fake.deny('load:app.notes_file', { rule: 'license_read_only', notify: false })
    renderApp(fake)
    expect(await screen.findByRole('link', { name: 'Loads' })).toBeInTheDocument()
    act(() => fake.deny('load:app.notes_file', { rule: 'license_outside_plan' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Loads' })).toBeNull())
  })

  it('what was not granted is said apart from the license, and then nothing is uploaded', async () => {
    const { fake } = setup({ missing: [{ atom: 'action:app.notes.delete' as never, rule: 'denied' }] })
    act(() => fake.deny('load:app.notes_file', { rule: 'license_read_only' }))
    const lacking = (await screen.findByText('You cannot run it. Missing:')).closest('div')!
    await waitFor(() => expect(document.querySelector('[data-license-block="license_read_only"]')).not.toBeNull())
    expect(within(lacking).getByText('action:app.notes.delete')).toBeInTheDocument()
    expect(within(lacking).queryByText('load:app.notes_file')).toBeNull()
    expect(screen.getByLabelText('Choose a file')).toBeDisabled()
    expect(await button('Try')).toBeDisabled()
  })

  it('the run that waits says why the license does not allow confirming it, and whose place is missing', async () => {
    const refusals = [
      [{ rule: 'license_no_seat', message: 'x', of: 'starter' }, 'Whoever started it has no seat in the license'],
      [{ rule: 'license_no_seat', message: 'x', of: 'caller' }, 'You have no seat in the license'],
      [{ rule: 'license_read_only', message: 'x', of: 'caller' }, 'The license is not in force'],
      [{ rule: 'license_new_rule', message: 'In the words of the engine.', of: 'caller' }, 'In the words of the engine.'],
    ] as const
    for (const [confirm_refusal, text] of refusals) {
      const { user } = setup({ run: [{ state: 'awaiting_confirmation', confirm_refusal: { ...confirm_refusal } }] })
      await user.click(await button('Load now'))
      const run = within(await screen.findByRole('region', { name: 'Run 1' }))
      expect(await run.findByText(new RegExp(text))).toBeInTheDocument()
      expect(run.queryByText(/Review the counts and confirm it/)).toBeNull()
      cleanup()
    }
  })

  it('the screen is named with the title the engine gives, even if the page does not see it', async () => {
    const fake = new FakeEngine()
    fake.loadScreenTitles = { 'app.prices': 'Price book' }
    fake.defineLoad({ id: 'app.price_list', title: 'Price list', screen: 'app.prices', mode: 'replace' }, { file: FILE })
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <LoadsView />
      </EngineProvider>,
    )
    expect(await screen.findByText('Price book')).toBeInTheDocument()
    expect(screen.getByText(/the records of “Price book” are removed/)).toBeInTheDocument()
    expect(screen.queryByText(/app\.prices/)).toBeNull()
  })

  it('the test warns about rows with an incomplete key', async () => {
    const { user } = setup({ preview: { warnings: [{ rule: 'load_key_incomplete', column: null, message: 'Rows with an empty part in their key: 2. They always enter as new.', count: 2 }] } })
    await user.click(await button('Try'))
    const note = within(await screen.findByRole('region', { name: 'What was read' }))
    expect(note.getByText(/always enter as new/)).toBeInTheDocument()
    expect(note.getByText('load_key_incomplete')).toBeInTheDocument()
  })

  it('a problem with the file is said by its name and with what the file does have', async () => {
    const { user } = setup({ preview: { rule: 'load_sheet_not_found', message: 'There is no sheet "Data".', options: ['Enero', 'Febrero'] } })
    await user.click(await button('Try'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('load_sheet_not_found')
    expect(alert).toHaveTextContent('Enero · Febrero')
  })

  it('uploads a file with its progress, uses it and removes it', async () => {
    const { fake, user } = setup({ file: null })
    expect(await screen.findByText(/There is no file like/)).toBeInTheDocument()
    expect(await button('Load now')).toBeDisabled()
    await user.upload(screen.getByLabelText('Choose a file'), new File(['a,b\n1,2'], 'mine.csv', { type: 'text/csv' }))
    expect(await screen.findByText('mine.csv')).toBeInTheDocument()
    expect(fake.loadUploads).toMatchObject([{ load: 'app.notes_file', name: 'mine.csv', bytes: 7 }])
    await user.click(await button('Try'))
    await waitFor(() => expect(fake.loadPreviews[0]?.input.upload).toBe(fake.loadUploads[0]!.upload))
    await user.click(await button('Remove'))
    await waitFor(() => expect(fake.loadUploads).toHaveLength(0))
  })

  it('a file over 256 MiB is not even sent', async () => {
    const { fake, user } = setup()
    const huge = new File(['x'], 'huge.csv')
    Object.defineProperty(huge, 'size', { value: 268_435_457 })
    await user.upload(await screen.findByLabelText('Choose a file'), huge)
    expect(await screen.findByRole('alert')).toHaveTextContent('load_upload_too_large')
    expect(fake.loadUploads).toHaveLength(0)
  })

  it('the app declares how large a load file may be', async () => {
    const { fake, user } = setup({}, 'accumulate', (f) => { f.statusLimits = { load_max_bytes: 300_000_000 } })
    const large = new File(['x'], 'large.csv')
    Object.defineProperty(large, 'size', { value: 268_435_457, configurable: true })
    await user.upload(await screen.findByLabelText('Choose a file'), large)
    await waitFor(() => expect(fake.loadUploads).toHaveLength(1))
    const larger = new File(['x'], 'larger.csv')
    Object.defineProperty(larger, 'size', { value: 300_000_001 })
    await user.upload(await screen.findByLabelText('Choose a file'), larger)
    expect(await screen.findByRole('alert')).toHaveTextContent('load_upload_too_large')
    expect(fake.loadUploads).toHaveLength(1)
  })

  it('runs, follows the progress and says the counts and what did not get in, by pages', async () => {
    const rejects = Array.from({ length: 120 }, (_, i) => ({ row: i + 2, cells: [{ column: 'Priority', field: 'priority', value: `x${i}`, rule: 'load_not_a_number', message: 'Not a number.' }], rule: null, message: null }))
    const { fake, user } = setup({
      run: [{ state: 'reading', progress: { rows: 10, total: 20 } }, { state: 'applying' }, { state: 'done', progress: null, counts: counts({ read: 123, rejected: 120 }), reject_groups: [{ column: 'Priority', rule: 'load_not_a_number', message: 'Not a number.', count: 120 }] }],
      rejects,
    })
    await user.type(await screen.findByLabelText('Note for whoever confirms'), 'march')
    await user.click(await button('Load now'))
    const panel = within(await screen.findByRole('region', { name: 'Run 1' }))
    expect(await panel.findByText('Loaded')).toBeInTheDocument()
    expect(fake.loadRuns[0]!.input).toEqual({ note: 'march' })
    expect(panel.getByText('120', { selector: 'dd' })).toBeInTheDocument()
    await user.click(panel.getByRole('button', { name: /See what did not enter/ }))
    expect(await panel.findByText('x0')).toBeInTheDocument()
    await user.click(panel.getByRole('button', { name: 'Next' }))
    expect(await panel.findByText('x119')).toBeInTheDocument()
    expect(panel.queryByText('x0')).toBeNull()
  })

  it('if it asks to confirm, it says where, does not offer to confirm here and goes on until the person confirms', async () => {
    const { fake, user } = setup({ confirms: true, run: [{ state: 'awaiting_confirmation', counts: counts(), expires_at: '2026-11-29T10:00:00Z' }] })
    await user.click(await button('Load now'))
    const panel = within(await screen.findByRole('region', { name: 'Run 1' }))
    expect(await panel.findByText('Waiting for you to confirm')).toBeInTheDocument()
    expect(panel.getByText(/confirm it in VillApps, under “Loads”/)).toBeInTheDocument()
    expect(panel.queryByRole('button', { name: /^Confirm/ })).toBeNull()
    expect(panel.getByText('What it would do:')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load now' })).toBeDisabled())
    await user.click(panel.getByRole('button', { name: 'Open “Loads” in VillApps' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'loads', args: {} }]))
    act(() => fake.resolveLoadRun(1, { state: 'failed', reason: 'load_counts_changed', message: 'The counts changed.', ended_at: '2026-11-28T10:05:00Z' }))
    expect(await panel.findByText('It did not enter')).toBeInTheDocument()
    expect(panel.getByText('load_counts_changed')).toBeInTheDocument()
    expect(panel.getByText('The records stayed as they were.')).toBeInTheDocument()
  })

  it('replacing warns clearly and, if the engine will not ask to confirm, asks beforehand', async () => {
    const { fake, user } = setup({}, 'replace')
    expect(await screen.findByText(/Replaces EVERYTHING/)).toBeInTheDocument()
    await user.click(await button('Load now'))
    expect(fake.loadRuns).toHaveLength(0)
    await user.click(await button('Yes, replace everything'))
    await waitFor(() => expect(fake.loadRuns).toHaveLength(1))
  })

  it('replacing on a screen that withdraws says so: they are withdrawn, not removed, and with a frozen one nothing gets in', async () => {
    const run = { state: 'done' as const, counts: counts({ removed: 2 }) }
    const { user } = setup({ run: [run] }, 'replace', (f) => {
      const notes = f.entry('app.notes')
      notes.definition = { ...(notes.definition as object), keeping: { freeze: { field: 'status', values: ['done'] }, delete: 'retire' } } as never
    })
    expect(await screen.findByText(/Replaces EVERYTHING: the records of “.*” are retired/)).toHaveTextContent('If one of them is frozen, nothing enters.')
    expect(screen.queryByText(/are removed/)).toBeNull()
    await user.click(await button('Load now'))
    expect(screen.getByRole('alert')).toHaveTextContent('are retired')
    await user.click(await button('Yes, replace everything'))
    expect(await screen.findByText('Retired')).toBeInTheDocument()
    expect(screen.queryByText('Removed')).toBeNull()
  })

  it('the yes to replace names the file and is valid only for it', async () => {
    let go: (() => void) | null = null
    let slow = true
    const { fake, user } = setup({}, 'replace', (f) => {
      const door = f as unknown as { uploadTransport: (...args: unknown[]) => Promise<unknown> }
      const real = door.uploadTransport
      door.uploadTransport = async (...args) => {
        if (slow) await new Promise<void>((r) => { go = r })
        return real(...args)
      }
    })
    const alert = () => within(screen.getByRole('alert'))
    await user.click(await button('Load now'))
    expect(alert().getByText('notes.xlsx')).toBeInTheDocument()
    // Choosing another closes it from the moment it starts uploading: it does not run with the previous one.
    await user.upload(screen.getByLabelText('Choose a file'), new File(['a'], 'mayo.csv'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(await button('Load now')).toBeDisabled()
    await waitFor(() => expect(go).not.toBeNull())
    act(() => go!())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load now' })).toBeEnabled())
    slow = false
    await user.click(await button('Load now'))
    expect(alert().getByText('mayo.csv')).toBeInTheDocument()
    // Removing it also does: the one from the folder stays, and it is asked again.
    await user.click(await button('Remove'))
    expect(screen.queryByRole('alert')).toBeNull()
    // An upload that does not arrive does not leave the previous yes at hand either.
    await user.click(await button('Load now'))
    const huge = new File(['x'], 'huge.csv')
    Object.defineProperty(huge, 'size', { value: 268_435_457 })
    await user.upload(screen.getByLabelText('Choose a file'), huge)
    expect(screen.queryByRole('button', { name: 'Yes, replace everything' })).toBeNull()
    expect(fake.loadRuns).toHaveLength(0)
    await user.click(await button('Load now'))
    await user.click(await button('Yes, replace everything'))
    await waitFor(() => expect(fake.loadRuns).toHaveLength(1))
    expect(fake.loadRuns[0]!.input.upload).toBeUndefined()
  })

  it('with the yes in view, it cannot be given while it is not ready to run', async () => {
    const { fake, user } = setup({ run: [{ state: 'reading' }] }, 'replace')
    await user.click(await button('Load now'))
    expect(await button('Yes, replace everything')).toBeEnabled()
    await fake.client().runLoad(fake.appId, 'app.notes_file')
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Yes, replace everything' })).toBeDisabled())
    expect(await button('Load now')).toBeDisabled()
  })

  it('without permission it says what is missing and does not allow running', async () => {
    setup({ missing: [{ atom: 'action:app.notes.create', rule: 'denied' }] as never })
    expect(await screen.findByText('You cannot run it. Missing:')).toBeInTheDocument()
    expect(screen.getByText(/Create in “Notes”/)).toBeInTheDocument()
    expect(await button('Load now')).toBeDisabled()
  })

  it('a run in progress of another load to the same screen is said and does not allow running', async () => {
    const fake = new FakeEngine()
    fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE })
    fake.defineLoad({ id: 'app.other', title: 'Other', screen: 'app.notes', mode: 'replace' }, { run: [{ state: 'applying' }] })
    await fake.client().runLoad(fake.appId, 'app.other')
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <LoadsView />
      </EngineProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByText('Notes file'))
    expect(await screen.findByText(/already in progress/)).toBeInTheDocument()
    expect(await button('Load now')).toBeDisabled()
  })

  it('the engine refuses to start: its rule is said', async () => {
    const { user } = setup({ runProblem: { rule: 'load_run_in_progress', message: 'Another run is in progress.' } })
    await user.click(await button('Load now'))
    expect(await screen.findByRole('alert')).toHaveTextContent('load_run_in_progress')
  })

  it('whoever is neither owner nor administrator does not see the settings', async () => {
    const fake = new FakeEngine()
    fake.me = { ...fake.me, group: 'sales' }
    fake.defineLoad({ id: 'app.notes_file', title: 'Notes file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE })
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <LoadsView />
      </EngineProvider>,
    )
    await button('Load now')
    expect(screen.queryByText('How it is read on this machine')).toBeNull()
  })
})

describe('this machine\'s settings', () => {
  it('go and come back without losing anything', () => {
    const all: LoadSettings = {
      source: { file_pattern: 'a*.csv', sheet: '2024', header_row: 3 },
      format: { csv: { delimiter: '\t', encoding: 'windows-1252' }, number: { decimal: ',', thousands: '', percent: true }, boolean: { true_values: ['ok', 'va'] } },
      columns: { due: { from: 'Fecha', formats: ['dd/mm/yyyy'] }, cost: { number: { decimal: ',', percent: true } } },
    }
    expect(settingsOf(draftOf(all), all)).toEqual(all)
    expect(settingsOf(draftOf({ source: { sheet: 2 } }))).toEqual({ source: { sheet: 2 } })
    expect(settingsOf(draftOf({}))).toEqual({})
  })
})

describe('sdk · loads', () => {
  it('`wait` stops when waiting for confirmation, and with `signal` it is cut off', async () => {
    const fake = new FakeEngine()
    fake.defineLoad({ id: 'app.notes_file', screen: 'app.notes', mode: 'accumulate', key: ['title'] }, { file: FILE, run: [{ state: 'simulating' }, { state: 'awaiting_confirmation' }] })
    const api = loads(fake.client(), fake.appId)
    const run = await api.run('app.notes_file')
    const seen: string[] = []
    const last = await api.wait('app.notes_file', run.id, { pollMs: 1, onChange: (r) => seen.push(r.state) })
    expect(last.state).toBe('awaiting_confirmation')
    expect(seen).toEqual(['simulating', 'awaiting_confirmation'])
    const stop = new AbortController()
    const waiting = api.wait('app.notes_file', run.id, { pollMs: 5, throughConfirmation: true, signal: stop.signal })
    stop.abort()
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('uploading with a renewed session is retried once; a name that does not work brings its rule', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const stop = client.followSession({ app: fake.appId })
    const session = fake.renewSession()
    const up = client.uploadLoadFile(fake.appId, 'app.notes_file', new Blob(['x']), 'a.csv')
    fake.announceSession(session)
    expect((await up).name).toBe('a.csv')
    delete window.__VILLAPPS_SESSION__
    const error = await client.uploadLoadFile(fake.appId, 'app.notes_file', new Blob(['x']), 'a.pdf').catch((e) => e)
    expect(error).toBeInstanceOf(EngineError)
    expect(error.details[0].rule).toBe('load_upload_name_invalid')
    stop()
  })
})
