import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { atomEntry, FakeEngine, renderApp } from '@villapps/base/testing'
import sample from './screen.json'

// The sample screen of the example: every piece of a work screen, drawn with the base's own classes and its ready-made
// pieces. It only runs when what is shown is the example.
describe.skipIf(process.env.VILLAPPS_TEST_APP !== 'example')('example · sample screen', () => {
  function engine() {
    const fake = new FakeEngine()
    fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.sample', ref: 'screen:app.sample' as never, file: 'app/screens/sample/screen.json', definition: sample as never }))
    ;(fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries.push({ label: { en: 'Sample', es: 'Muestra' }, screen: 'app.sample' })
    return fake
  }

  async function open(language?: string) {
    renderApp(engine(), language ? { language } : undefined)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: language === 'es' ? /Muestra/ : /Sample/ }))
    return user
  }

  it('the menu opens it and it shows every piece: buttons, fields, chips, table, card, steps, long list and empty', async () => {
    await open()
    expect(await screen.findByRole('heading', { level: 1, name: 'Sample' }, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).not.toHaveClass('primary')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('danger')
    // The one primary button of the screen is the step's.
    const primaries = screen.getAllByRole('button').filter((b) => b.classList.contains('primary'))
    expect(primaries.map((b) => b.textContent)).toEqual(['Next'])
    expect(screen.getByLabelText('Name', { selector: '#sample-name' })).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('Date')).toHaveAttribute('type', 'date')
    expect(screen.getByRole('combobox')).toHaveValue('open')
    const filters = within(screen.getByRole('group', { name: 'Status filters' })).getAllByRole('button')
    expect(filters.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false'])
    expect(within(screen.getByRole('group', { name: 'Active filters' })).getAllByRole('button', { name: /^Remove / })).toHaveLength(2)
    expect(within(screen.getAllByRole('table')[0]!).getAllByRole('row')).toHaveLength(9)
    expect(within(screen.getByRole('table', { name: 'Record card' })).getAllByRole('rowheader')).toHaveLength(4)
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'All records' })).getAllByRole('listitem')[0]).toHaveAttribute('aria-setsize', '5000')
    expect(screen.getByText('No attachments yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add attachment' })).toBeInTheDocument()
  })

  it('the chips and the search narrow the table, and with nothing left it shows the empty piece, in the language of the person', async () => {
    const user = await open('es')
    expect(await screen.findByRole('heading', { level: 1, name: 'Muestra' }, { timeout: 10_000 })).toBeInTheDocument()
    await user.click(within(screen.getByRole('group', { name: 'Filtros de estado' })).getByRole('button', { name: /Hecho/ }))
    expect(within(screen.getAllByRole('table')[0]!).getAllByRole('row')).toHaveLength(6)
    await user.click(screen.getByRole('button', { name: 'Quitar Abierto' }))
    expect(screen.getByText('Nadie coincide.')).toBeInTheDocument()
  })

  it('the steps do not go on with the step incomplete and finish with what was written', async () => {
    const user = await open()
    await screen.findByRole('heading', { level: 1, name: 'Sample' }, { timeout: 10_000 })
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await user.type(screen.getByLabelText('Name', { selector: '#sample-step-name' }), 'Iris')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Amount', { selector: '#sample-step-amount' }), '7')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(screen.getByRole('status')).toHaveTextContent('Record ready: Iris, 7.')
  })
})
