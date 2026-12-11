import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeEngine, type FakeFunctionDefinition } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'

const WAIT = { timeout: 4000 }

const charge = (selection: 'none' | 'one' | 'many', screenId = 'app.notes'): FakeFunctionDefinition => ({
  title: 'Charge',
  buttons: [{ screen: screenId, label: { en: 'Charge now', es: 'Cobrar ya' }, selection }],
})

function seed(fake: FakeEngine) {
  fake.insert('notes', { title: 'Buy milk', status: 'open', cost: '1.00', pinned: false })
  fake.insert('notes', { title: 'Write report', status: 'done', cost: '2.00', pinned: true })
  fake.insert('notes', { title: 'Call Ana', status: 'open', cost: '3.00', pinned: false })
}

describe('capture · code action buttons', () => {
  it('without available actions it draws nothing, not even checkboxes', async () => {
    const fake = new FakeEngine()
    seed(fake)
    renderApp(fake)
    await screen.findByText('3 records')
    expect(screen.queryByRole('group', { name: 'Actions' })).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('a denied action, an unapproved one or one with a button on another screen does not show', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.other', charge('none', 'app.tags'))
    fake.defineFunction('app.pending', { ...charge('none'), state: 'pending_approval' })
    fake.defineFunction('app.nogrant', charge('none'))
    fake.deny('function:app.nogrant')
    renderApp(fake)
    await screen.findByText('3 records')
    await waitFor(() => expect(fake.requests.some((r) => r.path.endsWith('/functions/available'))).toBe(true))
    expect(screen.queryByRole('button', { name: 'Charge now' })).toBeNull()
  })

  it('a button without selection runs when pressed, shows its progress and its result', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', charge('none'))
    fake.answerFunction('app.charge', { charged: 3 }, { progress: [{ n: 1 }] })
    const user = userEvent.setup()
    renderApp(fake)
    const button = await screen.findByRole('button', { name: 'Charge now' })
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(button).toBeEnabled()
    await user.click(button)
    expect(await screen.findByText(/Running: .*"n":1/)).toBeInTheDocument()
    expect(await screen.findByText('Done: {"charged":3}', undefined, WAIT)).toBeInTheDocument()
    expect(fake.functionRuns[0]).toMatchObject({ function: 'app.charge', selection: null, state: 'done' })
  })

  it('with "many" selection: checkboxes, button disabled until something is chosen and the selection goes with the run', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', charge('many'))
    fake.answerFunction('app.charge', (_input, selection) => `charged ${selection!.ids.length}`)
    const user = userEvent.setup()
    renderApp(fake)
    const button = await screen.findByRole('button', { name: 'Charge now' })
    await screen.findByText('3 records')
    expect(button).toBeDisabled()
    await user.click(await screen.findByLabelText('Select record 1'))
    await user.click(screen.getByLabelText('Select record 3'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    expect(button).toBeEnabled()
    await user.click(button)
    expect(await screen.findByText('Done: charged 2', undefined, WAIT)).toBeInTheDocument()
    expect(fake.functionRuns[0]!.selection).toEqual({ screen: 'app.notes', ids: [1, 3] })
  })

  it('"Elegir todos" checks the page; with "one" selection the button asks for exactly one record', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.one', charge('one'))
    fake.defineFunction('app.many', { title: 'Many', buttons: [{ screen: 'app.notes', label: 'Many', selection: 'many' }] })
    const user = userEvent.setup()
    renderApp(fake)
    const one = await screen.findByRole('button', { name: 'Charge now' })
    await screen.findByText('3 records')
    await user.click(screen.getByLabelText('Select all records on this page'))
    expect(screen.getByText('3 selected')).toBeInTheDocument()
    expect(one).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Many' })).toBeEnabled()
    await user.click(screen.getByLabelText('Select all records on this page'))
    await user.click(screen.getByLabelText('Select record 2'))
    expect(one).toBeEnabled()
  })

  it('with "one" there is no select-all checkbox', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.one', charge('one'))
    renderApp(fake)
    await screen.findByRole('button', { name: 'Charge now' })
    await screen.findByText('3 records')
    expect(screen.queryByLabelText('Select all records on this page')).toBeNull()
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })

  it('Cancelar stops the run in the engine and says so', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', charge('none'))
    fake.answerFunction('app.charge', 'ok', { progress: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] })
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Charge now' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('The action was cancelled.')).toBeInTheDocument()
    await waitFor(() => expect(fake.functionRuns[0]).toMatchObject({ state: 'interrupted', reason: 'cancelled' }))
    expect(screen.getByRole('button', { name: 'Charge now' })).toBeEnabled()
  })

  it('if the code fails, the error shows by its name; if the engine rejects it, its notice', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', charge('none'))
    fake.answerFunction('app.charge', () => {
      throw new RangeError('too many orders')
    })
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Charge now' }))
    expect(await screen.findByText('RangeError: too many orders', undefined, WAIT)).toBeInTheDocument()

    fake.defineFunction('app.charge', { ...charge('none'), input: { type: 'object', required: ['currency'] } })
    await user.click(screen.getByRole('button', { name: 'Charge now' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/input/i)
  })

  it('a button sends no input: with an input that does not admit null it is rejected; with one that admits null it runs', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', { ...charge('none'), input: { type: 'object', properties: { note: { type: 'string' } } } })
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Charge now' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/expected object/i)
    expect(fake.functionRuns).toHaveLength(0)

    fake.defineFunction('app.charge', { ...charge('none'), input: { type: ['object', 'null'], properties: { note: { type: 'string' } } } })
    fake.answerFunction('app.charge', 'ok')
    await user.click(screen.getByRole('button', { name: 'Charge now' }))
    await waitFor(() => expect(fake.functionRuns[0]).toMatchObject({ input: null, state: 'done' }), WAIT)
  })

  it('a run interrupted by time says so with its reason', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', charge('none'))
    fake.answerFunction('app.charge', 'ok', { fail: { interrupted: 'deadline' } })
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Charge now' }))
    expect(await screen.findByText('The action ran out of time and was stopped.', undefined, WAIT)).toBeInTheDocument()
  })

  it('the label comes out in the user\'s language', async () => {
    const fake = new FakeEngine()
    seed(fake)
    fake.defineFunction('app.charge', { title: { en: 'Charge', es: 'Cobrar' }, buttons: [{ screen: 'app.notes', label: 'Cobrar ya', selection: 'none' }] })
    renderApp(fake, { language: 'es' })
    expect(await screen.findByRole('button', { name: 'Cobrar ya' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Acciones' })).toBeInTheDocument()
  })
})
