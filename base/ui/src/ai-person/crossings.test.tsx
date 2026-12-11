import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { exportLanguage } from '../../../sdk'
import type { WindowCommandAnswer, WindowTarget, WindowView } from '../../../sdk'
import type { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { engineWith } from '../../../testing/screens'

// What the AI with the person shares with the screen pieces: details, sequences, layout, home page and files.

const relation = (name: string, to: string) => ({ name, type: 'relation', relation: { screen: `app.${to}`, display: ['name'] } })
const name = { name: 'name', type: 'text', required: true }

async function open(before?: (fake: FakeEngine) => void) {
  const fake = engineWith(
    {
      name: 'orders', title: 'Orders', fields: [name, { name: 'code', type: 'code', label: 'Code' }, { name: 'place', type: 'location', label: 'Place' }, { name: 'photos', type: 'photo', label: 'Photos' }], columns: ['name'],
      extra: { details: [{ screen: 'app.lines', by: 'parent', title: 'Order lines' }], capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code', 'name'] }] } },
    },
    { name: 'lines', title: 'Lines', fields: [name, relation('parent', 'orders')], columns: ['name'] },
  )
  fake.capabilities.push('ai-with-person')
  fake.insert('orders', { name: 'First', place: '19.5,-99.25' })
  fake.insert('lines', { name: 'Bolt', parent: 1 })
  before?.(fake)
  renderApp(fake)
  await waitFor(() => expect(fake.ai.connected).toBe(true))
  const show = async (target: WindowTarget): Promise<WindowCommandAnswer['result']> => {
    let out: WindowCommandAnswer | undefined
    void fake.ai.show(target).then((answer) => (out = answer))
    await waitFor(() => expect(out).toBeDefined())
    return out!.result
  }
  const see = async (): Promise<WindowView> => (await fake.ai.see()).view!
  return { fake, show, see, user: userEvent.setup() }
}

describe('the AI with the person and the screen pieces', () => {
  it('a line opened from a detail is the form in view, and it is not overwritten', async () => {
    const { show, see, user } = await open()
    await user.click((await screen.findAllByRole('button', { name: 'First' }))[0]!)
    await user.click(await screen.findByRole('button', { name: 'Bolt' }))
    await screen.findByRole('form', { name: /Lines · #1/ })
    expect((await see()).form).toMatchObject({ screen: 'app.lines', record: 1 })
    expect(await show({ screen: 'app.lines' })).toBe('form_open')
    await user.click(screen.getByRole('button', { name: 'Back to Orders' }))
    await waitFor(async () => expect((await see()).form).toMatchObject({ screen: 'app.orders', record: 1 }))
  })

  it('the steps of a sequence count as an open form and say what they carry', async () => {
    const { show, see, user } = await open()
    await user.click(await screen.findByRole('button', { name: /Quick add/ }))
    await user.keyboard('A7{Enter}')
    await screen.findByText('Quick add · step 2 of 2')
    expect(await show({ screen: 'app.lines' })).toBe('form_open')
    expect((await see()).form).toMatchObject({ screen: 'app.orders', record: null, fields: [{ name: 'code', value: 'A7', changed: true }, { name: 'name', value: '', changed: false }] })
    await user.keyboard('Second{Enter}')
    await screen.findByRole('form', { name: /New: Orders/ })
    expect(await show({ screen: 'app.lines' })).toBe('form_open')
    expect((await see()).form!.fields.find((f) => f.name === 'name')).toMatchObject({ value: 'Second' })
  })

  it('a step with files says their names, not that there is something', async () => {
    const { see, user } = await open((fake) => {
      fake.entry('app.orders').definition = { ...(fake.entry('app.orders').definition as object), capture: { sequences: [{ id: 'shots', name: 'Shots', steps: ['photos', 'code'] }] } } as never
    })
    await user.click(await screen.findByRole('button', { name: /Shots/ }))
    const bytes = new Uint8Array(64).fill(1).map((x, i) => [0xff, 0xd8, 0xff][i] ?? x)
    await user.upload(await screen.findByLabelText('Photos', { selector: 'input[type=file]' }), [new File([bytes], 'a.jpg', { type: 'image/jpeg' }), new File([bytes], 'b.jpg', { type: 'image/jpeg' })])
    expect((await see()).form!.fields[0]).toMatchObject({ name: 'photos', value: 'a.jpg, b.jpg', changed: true })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next step' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Next step' }))
    await screen.findByText('Shots · step 2 of 2')
    expect((await see()).form!.fields[0]).toMatchObject({ name: 'photos', value: 'a.jpg, b.jpg', changed: true })
  })

  it('while the owner arranges the card they are not taken out of there', async () => {
    const { show, user } = await open((fake) => {
      fake.entry('app.orders').definition = { ...(fake.entry('app.orders').definition as object), layout: { form: [{ block: 'name', x: 0, y: 0, w: 6, h: 2 }] } } as never
    })
    await user.click((await screen.findAllByRole('button', { name: 'First' }))[0]!)
    await user.click(await screen.findByRole('button', { name: /Arrange/ }))
    expect(await show({ screen: 'app.lines' })).toBe('form_open')
  })

  it('a proposal is reviewed with its details and a command clears the filters the list was opened with', async () => {
    const { fake, show, see, user } = await open()
    fake.ai.propose({ screen: 'app.orders', values: { name: 'From the AI' } })
    const notice = (await screen.findAllByRole('button', { name: /Review/ }))[0]!
    await user.click(notice)
    const form = await screen.findByRole('form', { name: /New: Orders/ })
    expect(await within(form).findByDisplayValue('From the AI')).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.orders!.at(-1)).toMatchObject({ name: 'From the AI' }))
    // With details, the record just saved stays open, now without the proposal.
    const saved = await screen.findByRole('form', { name: /Orders · #2/ })
    expect(saved.querySelector('[data-proposal]')).toBeNull()
    await user.click(within(saved).getByRole('button', { name: 'Cancel' }))
    expect(await show({ screen: 'app.orders', filter: [{ field: 'name', op: 'eq', value: 'First' }] })).toBe('arrived')
    expect((await see()).list).toMatchObject({ total: 1 })
  })

  it('the home page is the start view and the AI can take the person to it', async () => {
    const { show, see } = await open((fake) => {
      fake.setDefinition('app.main', { ...(fake.entry('app.main').definition as object), home: { accesses: [{ screen: 'app.lines' }] } })
    })
    expect(await show({ screen: 'app.lines' })).toBe('arrived')
    expect(await show({ view: 'home' })).toBe('arrived')
    expect((await see()).place).toMatchObject({ kind: 'view', view: 'home' })
    expect(screen.getAllByRole('link', { name: /Lines/ })).toHaveLength(2)
  })

  it('with a half-done load the person is not taken out of the loads; once the file is dropped, yes', async () => {
    const { show, user } = await open((fake) => {
      fake.defineLoad({ id: 'app.orders_file', title: 'Orders file', screen: 'app.orders', mode: 'accumulate', key: ['name'] }, { file: null })
    })
    await user.click(await screen.findByRole('link', { name: 'Loads' }))
    await user.upload(await screen.findByLabelText('Choose a file'), new File(['name\nA'], 'mine.csv', { type: 'text/csv' }))
    await screen.findByText('mine.csv')
    expect(await show({ screen: 'app.lines' })).toBe('form_open')
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(screen.queryByText('mine.csv')).toBeNull())
    expect(await show({ screen: 'app.lines' })).toBe('arrived')
  })

  it('export takes the files by their name and the page language', async () => {
    URL.createObjectURL = () => 'blob:1'
    URL.revokeObjectURL = () => undefined
    const { fake, user } = await open()
    await user.click(await screen.findByRole('button', { name: /^Export$/ }))
    await user.click(screen.getByRole('button', { name: /^CSV/ }))
    await screen.findByText(/^Rows exported: 1 /)
    expect(fake.exported).toEqual([{ list: 'app.orders', body: { format: 'csv', columns: ['name', 'photos'], language: 'en' } }])
    expect(['ar', 'ar-EG', 'zh-TW', 'es-MX', 'fr'].map(exportLanguage)).toEqual(['ar', 'ar', 'zh-CN', 'es', undefined])
  })
})
