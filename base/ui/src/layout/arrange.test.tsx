import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlacedBlock } from '../../../sdk'
import { renderApp } from '../../../testing/render'
import { engineWith, type TestScreen } from '../../../testing/screens'

vi.mock('../panels/sources', () => ({
  panelLoaders: {
    '/x/app/screens/docks/Panel.tsx': async () => {
      const { createElement } = await import('react')
      return { default: () => createElement('p', null, 'own panel here') }
    },
  },
}))

const field = (name: string, extra: Record<string, unknown> = {}) => ({ name, type: 'text', ...extra })
const orders: TestScreen = {
  name: 'orders',
  title: 'Orders',
  fields: [field('code', { required: true }), field('city'), field('notes'), field('status', { required: true, default: 'new' })],
  columns: ['code'],
  extra: { details: [{ screen: 'app.lines', by: 'parent', title: 'Order lines' }] },
}
const lines: TestScreen = { name: 'lines', title: 'Lines', fields: [field('what'), { name: 'parent', type: 'relation', relation: { screen: 'app.orders', display: ['code'] } }], columns: ['what'] }
const box = (block: string, x: number, y: number, width: number, height = 2, hidden = false): PlacedBlock => ({ block, x, y, width, height, hidden })
const FORM = [box('city', 0, 0, 6), box('code', 6, 0, 6), box('notes', 0, 2, 12, 2, true), box('status', 0, 4, 4), box('detail.app.lines', 4, 4, 8, 6)]

const setup = (form?: PlacedBlock[]) => {
  const fake = engineWith({ ...orders, extra: { ...orders.extra, ...(form ? { layout: { form } } : {}) } }, lines)
  fake.insert('orders', { code: 'A1', city: 'Lima', notes: 'fragile', status: 'new' })
  fake.insert('lines', { what: 'Bolt', parent: 1 })
  return fake
}
const openFirst = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'A1' }))
  return screen.findByRole('form', { name: /Orders/ })
}
const cells = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-block]')].map((c) => c.dataset.block)
const cssBox = (element: HTMLElement) => ['--col', '--row', '--columns', '--rows'].map((name) => Number(element.style.getPropertyValue(name)))
const puts = (fake: ReturnType<typeof setup>) => fake.requests.filter((r) => r.method === 'PUT' && r.path.endsWith('/layout'))
const arrange = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Arrange form' }))
  return screen.findByRole('region', { name: 'Arrange form' })
}
const group = (editor: HTMLElement, name: string) => within(editor).getByRole('group', { name })
/** A drag: jsdom has no `PointerEvent`, so it goes as a mouse event with the same name. */
const pointer = (target: EventTarget, type: string, clientX: number, clientY: number) =>
  act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY })))
const gridWidth = (width: number) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width, height: 0, x: 0, y: 0, top: 0, left: 0, right: width, bottom: 0, toJSON: () => ({}) })

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.style.direction = ''
})

describe('the record sheet according to its layout', () => {
  it('each block goes in its place, hidden ones do not show and details are one more block', async () => {
    renderApp(setup(FORM))
    const form = await openFirst(userEvent.setup())
    await waitFor(() => expect(cells(form)).toEqual(['city', 'code', 'status', 'detail.app.lines']))
    expect(cssBox(form.querySelector('[data-block="code"]')!)).toEqual([7, 1, 6, 2])
    expect(within(form).queryByLabelText(/notes/)).toBeNull()
    expect(await within(form).findByRole('button', { name: 'Bolt' })).toBeInTheDocument()
    expect(form.querySelector('[data-block="detail.app.lines"]')).toHaveClass('fixed-height')
  })

  it('without a layout it is painted as usual', async () => {
    renderApp(setup())
    const form = await openFirst(userEvent.setup())
    expect(cells(form)).toEqual(['code', 'city', 'notes', 'status'])
    expect(form.querySelector('.arranged')).toBeNull()
    expect(form.querySelector<HTMLElement>('[data-block="code"]')!.getAttribute('style')).toBeNull()
  })

  it('a hidden field is shown if the save points to it', async () => {
    const fake = setup([box('code', 0, 0, 12), box('city', 0, 2, 12, 2, true), box('notes', 0, 4, 12, 2, true)])
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /Orders/ })
    await waitFor(() => expect(cells(form)).not.toContain('notes'))
    ;(fake.atoms.find((a) => a.id === 'app.orders')!.definition as unknown as { fields: Array<{ name: string; required?: boolean }> }).fields.find((f) => f.name === 'notes')!.required = true
    await user.type(within(form).getByLabelText(/code/), 'x')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await within(form).findByText(/notes is required/)).toBeInTheDocument()
    expect(cells(form)).toContain('notes')
    expect(cells(form)).not.toContain('city')
  })

  it('and if it arrives with a proposed value, as an already linked row', async () => {
    const fake = setup()
    ;(fake.atoms.find((a) => a.id === 'app.lines')!.definition as unknown as Record<string, unknown>).layout = { form: [box('what', 0, 0, 12), box('parent', 0, 2, 12, 2, true)] }
    renderApp(fake)
    const user = userEvent.setup()
    await openFirst(user)
    await user.click(await screen.findByRole('button', { name: /Order lines/ }))
    const child = await screen.findByRole('form', { name: /Lines/ })
    await waitFor(() => expect(child.querySelector('.arranged')).not.toBeNull())
    expect(cells(child)).toEqual(['what', 'parent'])
  })

  it('a reserved field, which the engine leaves out of the layout, goes at the end and is never lost', async () => {
    const fake = setup(FORM)
    fake.deny('field:app.orders.city')
    renderApp(fake)
    const form = await openFirst(userEvent.setup())
    await waitFor(() => expect(cells(form)).toEqual(['code', 'status', 'detail.app.lines', 'city']))
    expect(cssBox(form.querySelector('[data-block="city"]')!)).toEqual([1, 11, 12, 1])
  })

  it('in a new record the details do not show and their notice stays at the bottom', async () => {
    renderApp(setup(FORM))
    await userEvent.setup().click(await screen.findByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /Orders/ })
    await waitFor(() => expect(cells(form)).toEqual(['city', 'code', 'status']))
    expect(screen.getByText('Save the record to capture its related rows.')).toBeInTheDocument()
  })

  it('if it cannot be read, it looks as usual and says so', async () => {
    const fake = setup(FORM)
    fake.layoutFailure = { status: 500, code: 'internal_error', message: 'Boom.' }
    renderApp(fake)
    const form = await openFirst(userEvent.setup())
    expect(cells(form)).toEqual(['code', 'city', 'notes', 'status'])
    expect(await screen.findByText(/layout of this screen could not be read/)).toBeInTheDocument()
  })

  it('an engine that does not serve layouts does not receive the question', async () => {
    const fake = setup(FORM)
    fake.capabilities = fake.capabilities.filter((c) => c !== 'screen-pieces')
    renderApp(fake)
    await openFirst(userEvent.setup())
    expect(fake.requests.some((r) => r.path.endsWith('/layout'))).toBe(false)
  })

  it('it changes by itself when the owner arranges it in another window, without losing what was typed', async () => {
    const fake = setup(FORM)
    renderApp(fake)
    const user = userEvent.setup()
    const form = await openFirst(user)
    const city = within(form).getByLabelText(/city/)
    await user.type(city, ' norte')
    fake.ownerLayouts['app.orders'] = { form: { blocks: [box('notes', 0, 0, 12), ...FORM.filter((b) => b.block !== 'notes').map((b) => ({ ...b, y: b.y + 2 }))], changed_at: new Date(0).toISOString() } }
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(cells(form)[0]).toBe('notes'))
    expect(within(form).getByLabelText(/city/)).toHaveValue('Lima norte')
    expect(within(form).getByLabelText(/city/)).toBe(city)
  })
})

describe('the owner arranges the record sheet', () => {
  it('with the keyboard it moves and stretches, and on save the whole part is sent and it shows that way', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await openFirst(user)
    const editor = await arrange(user)
    expect(cssBox(group(editor, 'city'))).toEqual([4, 1, 3, 2])
    within(editor).getByRole('button', { name: 'Move city' }).focus()
    await user.keyboard('{ArrowUp}')
    expect(cssBox(group(editor, 'city'))).toEqual([4, 1, 3, 2])
    within(editor).getByRole('button', { name: 'Move code' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(cssBox(group(editor, 'code'))).toEqual([2, 1, 3, 2])
    expect(cssBox(group(editor, 'city'))).toEqual([4, 3, 3, 2])
    expect(within(editor).getByRole('status')).toHaveTextContent('code: columns 2 to 4, row 1, height 2')
    within(editor).getByRole('button', { name: 'Resize code' }).focus()
    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(cssBox(group(editor, 'code'))).toEqual([2, 1, 4, 3])
    await user.click(within(editor).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Layout saved: this is what everyone will see.')).toBeInTheDocument()
    const sent = puts(fake)[0]!.body as { form: PlacedBlock[]; list?: unknown }
    expect(sent.list).toBeUndefined()
    expect(sent.form.map((b) => b.block).sort()).toEqual(['city', 'code', 'detail.app.lines', 'notes', 'status'])
    expect(sent.form.find((b) => b.block === 'code')).toEqual(box('code', 1, 0, 4, 3))
    const form = screen.getByRole('form', { name: /Orders/ })
    await waitFor(() => expect(cssBox(form.querySelector('[data-block="code"]')!)).toEqual([2, 1, 4, 3]))
  })

  it('with the pointer it drags a block and stretches its corner; with Escape it goes back to where it was', async () => {
    gridWidth(1188)
    renderApp(setup(FORM))
    const user = userEvent.setup()
    await openFirst(user)
    const editor = await arrange(user)
    const code = group(editor, 'code')
    pointer(code, 'pointerdown', 700, 10)
    pointer(window, 'pointermove', 100, 10)
    expect(cssBox(code)).toEqual([1, 1, 6, 2])
    expect(cssBox(group(editor, 'city'))).toEqual([1, 3, 6, 2])
    pointer(window, 'pointerup', 100, 10)
    pointer(window, 'pointermove', 900, 10)
    expect(cssBox(code)).toEqual([1, 1, 6, 2])
    pointer(within(code).getByRole('button', { name: 'Resize code' }), 'pointerdown', 590, 60)
    pointer(window, 'pointermove', 390, 136)
    expect(cssBox(code)).toEqual([1, 1, 4, 4])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(cssBox(code)).toEqual([1, 1, 6, 2])
  })

  it('right to left, the arrows and the drag go where they appear', async () => {
    document.documentElement.style.direction = 'rtl'
    gridWidth(1188)
    const real = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation((e, p) => Object.assign(Object.create(real(e, p)), { direction: 'rtl' }))
    renderApp(setup([box('code', 6, 0, 3), ...FORM.filter((b) => b.block !== 'code')]))
    const user = userEvent.setup()
    await openFirst(user)
    const editor = await arrange(user)
    within(editor).getByRole('button', { name: 'Move code' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(cssBox(group(editor, 'code'))[0]).toBe(8)
    pointer(group(editor, 'code'), 'pointerdown', 500, 10)
    pointer(window, 'pointermove', 400, 10)
    expect(cssBox(group(editor, 'code'))[0]).toBe(9)
  })

  it('hides and shows blocks; a required one without a default value cannot, and it says why', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await openFirst(user)
    const editor = await arrange(user)
    const code = within(editor).getByRole('button', { name: 'Hide code' })
    expect(code).toHaveAttribute('aria-disabled', 'true')
    expect(code).toHaveAccessibleDescription(/required and has no default value/)
    await user.click(code)
    expect(within(editor).getByRole('status')).toHaveTextContent(/required and has no default value/)
    await user.click(within(editor).getByRole('button', { name: 'Hide status' }))
    await user.click(within(editor).getByRole('button', { name: 'Hide notes' }))
    await user.click(within(editor).getByRole('button', { name: 'Show notes' }))
    await user.click(within(editor).getByRole('button', { name: 'Hide Order lines' }))
    await user.click(within(editor).getByRole('button', { name: 'Save' }))
    const form = await screen.findByRole('form', { name: /Orders/ })
    await waitFor(() => expect(cells(form)).toEqual(['code', 'city', 'notes']))
    expect((puts(fake)[0]!.body as { form: PlacedBlock[] }).form.filter((b) => b.hidden).map((b) => b.block)).toEqual(['status', 'detail.app.lines'])
  })

  it('the last visible block cannot be hidden', async () => {
    const fake = engineWith({ name: 'orders', title: 'Orders', fields: [field('code'), field('city')], columns: ['code'] })
    fake.insert('orders', { code: 'A1' })
    renderApp(fake)
    const user = userEvent.setup()
    await openFirst(user)
    const editor = await arrange(user)
    await user.click(within(editor).getByRole('button', { name: 'Hide city' }))
    expect(within(editor).getByRole('button', { name: 'Hide code' })).toHaveAccessibleDescription('At least one block has to stay in view.')
  })

  it('if the engine rejects it, it names the block and the rule, and stays in edit mode', async () => {
    const fake = setup(FORM)
    renderApp(fake)
    const user = userEvent.setup()
    await openFirst(user)
    const editor = await arrange(user)
    // The rule changed in the engine while arranging: city is now required.
    ;(fake.atoms.find((a) => a.id === 'app.orders')!.definition as unknown as { fields: Array<{ name: string; required?: boolean }> }).fields.find((f) => f.name === 'city')!.required = true
    await user.click(within(editor).getByRole('button', { name: 'Hide city' }))
    await user.click(within(editor).getByRole('button', { name: 'Save' }))
    const alert = await within(editor).findByRole('alert')
    expect(alert).toHaveTextContent('The layout breaks a rule.')
    expect(within(alert).getByRole('listitem')).toHaveTextContent(/city: .*layout_required_hidden/)
    expect(group(editor, 'city')).toHaveClass('is-wrong')
    expect(fake.ownerLayouts['app.orders']?.form).toBeUndefined()
  })

  it('the owner\'s wins over the file; «Reset» removes it and the declared one returns', async () => {
    const fake = setup(FORM)
    fake.ownerLayouts['app.orders'] = { form: { blocks: [box('notes', 0, 0, 12)], changed_at: new Date(0).toISOString() } }
    renderApp(fake)
    const user = userEvent.setup()
    const form = await openFirst(user)
    await waitFor(() => expect(cells(form)[0]).toBe('notes'))
    const editor = await arrange(user)
    await user.click(within(editor).getByRole('button', { name: 'Reset' }))
    expect(await screen.findByText('The screen went back to its original arrangement.')).toBeInTheDocument()
    await waitFor(() => expect(cells(form)).toEqual(['city', 'code', 'status', 'detail.app.lines']))
    const again = await arrange(user)
    expect(within(again).queryByRole('button', { name: 'Reset' })).toBeNull()
  })

  it('cancelling saves nothing and what was typed in the sheet is still there', async () => {
    const fake = setup(FORM)
    renderApp(fake)
    const user = userEvent.setup()
    const form = await openFirst(user)
    await user.type(within(form).getByLabelText(/city/), ' sur')
    const editor = await arrange(user)
    expect(screen.queryByRole('form', { name: /Orders/ })).toBeNull()
    await user.click(within(editor).getByRole('button', { name: 'Cancel' }))
    expect(within(screen.getByRole('form', { name: /Orders/ })).getByLabelText(/city/)).toHaveValue('Lima sur')
    expect(puts(fake)).toHaveLength(0)
  })

  it('whoever the engine does not let arrange is not offered it', async () => {
    const fake = setup(FORM)
    fake.canArrange = false
    renderApp(fake)
    const form = await openFirst(userEvent.setup())
    await waitFor(() => expect(cells(form)).toContain('detail.app.lines'))
    expect(screen.queryByRole('button', { name: 'Arrange form' })).toBeNull()
  })
})

describe('the list with its own panel', () => {
  const docks = (layout?: PlacedBlock[]) => {
    const fake = engineWith({ name: 'docks', title: 'Docks', fields: [field('code')], columns: ['code'], extra: { panel: true, ...(layout ? { layout: { list: layout } } : {}) } })
    fake.insert('docks', { code: 'A1' })
    return fake
  }

  it('the table and the panel go in their place, and the panel can be hidden but the table cannot', async () => {
    const fake = docks([box('table', 0, 0, 8, 6), box('panel', 8, 0, 4, 6)])
    const { container } = renderApp(fake)
    const user = userEvent.setup()
    expect(await screen.findByText('own panel here')).toBeInTheDocument()
    await waitFor(() => expect(container.querySelector('.layout-list.arranged')).not.toBeNull())
    expect(cssBox(container.querySelector('[data-block="panel"]')!)).toEqual([9, 1, 4, 6])
    await user.click(await screen.findByRole('button', { name: 'Arrange screen' }))
    const editor = await screen.findByRole('region', { name: 'Arrange screen' })
    expect(within(editor).getByRole('button', { name: 'Hide Table' })).toHaveAccessibleDescription('The table is the list itself: it is always shown.')
    await user.click(within(editor).getByRole('button', { name: 'Hide Panel' }))
    await user.click(within(editor).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Layout saved: this is what everyone will see.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('own panel here')).toBeNull())
    expect((puts(fake)[0]!.body as { list: PlacedBlock[] }).list.find((b) => b.block === 'panel')!.hidden).toBe(true)
    expect(screen.getByRole('button', { name: 'A1' })).toBeInTheDocument()
  })

  it('without a panel there is nothing to arrange', async () => {
    renderApp(setup())
    await screen.findByRole('button', { name: 'A1' })
    expect(screen.queryByRole('button', { name: 'Arrange screen' })).toBeNull()
  })
})
