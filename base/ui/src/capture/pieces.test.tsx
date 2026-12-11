import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localDay } from '../../../sdk'
import { atomEntry } from '../../../testing/fixtures'
import type { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { engineWith } from '../../../testing/screens'

// The own panels that «are on disk».
vi.mock('../panels/sources', () => ({
  panelLoaders: {
    '/x/app/screens/docks/Panel.tsx': async () => {
      const { createElement } = await import('react')
      return {
        default: ({ screenId, selection, refresh }: { screenId: string; selection: { ids: number[]; records: Array<{ name?: unknown }> }; refresh: () => void }) =>
          createElement('div', null, createElement('p', null, `panel of ${screenId}: ${selection.ids.join(',')} ${selection.records.map((r) => String(r.name)).join(',')}`), createElement('button', { onClick: refresh }, 'reread')),
      }
    },
    '/x/app/screens/broken/Panel.tsx': async () => ({
      default: () => {
        throw new Error('kaboom in the panel')
      },
    }),
  },
}))

const photo = (name: string) => new File([new Uint8Array(64).fill(1).map((x, i) => [0xff, 0xd8, 0xff][i] ?? x)], name, { type: 'image/jpeg' })

const day = (offset: number) => {
  const now = new Date()
  return localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset))
}

const relation = (name: string, to: string) => ({ name, type: 'relation', relation: { screen: `app.${to}`, display: ['name'] } })
const name = { name: 'name', type: 'text', required: true }
const rows = () => screen.getAllByRole('row').slice(1).map((r) => r.textContent ?? '')
const reads = (fake: FakeEngine, table: string) => fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith(`/screens/app.${table}/records`))
const lastRead = (fake: FakeEngine, table: string) => reads(fake, table).at(-1)!
const open = async (label: RegExp | string) => (await screen.findAllByRole('button', { name: label }))[0]!

describe('detail panels', () => {
  const setup = (extra: Record<string, unknown> = {}) => {
    const fake = engineWith(
      { name: 'orders', title: 'Orders', fields: [name], columns: ['name'], extra: { details: [{ screen: 'app.lines', by: 'parent', title: 'Order lines' }, { screen: 'app.hours', by: 'number' }], ...extra } },
      { name: 'lines', title: 'Lines', fields: [name, relation('parent', 'orders')], columns: ['name'], list: { filter: [{ field: 'name', op: 'ne', value: 'hidden' }], wrap: ['name'] } },
      { name: 'hours', title: 'Hours', fields: [name, { name: 'number', type: 'integer' }], columns: ['name'] },
    )
    fake.insert('orders', { name: 'First' })
    fake.insert('orders', { name: 'Second' })
    fake.insert('lines', { name: 'Bolt', parent: 1 })
    fake.insert('lines', { name: 'Nut', parent: 2 })
    fake.insert('lines', { name: 'hidden', parent: 1 })
    fake.insert('hours', { name: 'Morning', number: 1 })
    return fake
  }

  it('the form shows that record\'s rows, by relation or by number, with the child screen\'s filter and layout', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await open('First'))
    const lines = await screen.findByRole('region', { name: 'Order lines' })
    expect(await within(lines).findByRole('button', { name: 'Bolt' })).toBeInTheDocument()
    expect(within(lines).queryByText('Nut')).toBeNull()
    expect(within(lines).queryByText('hidden')).toBeNull()
    expect(within(lines).getByText('Showing 1 of 1.')).toBeInTheDocument()
    expect(within(lines).getByRole('cell')).toHaveClass('wrap')
    expect(await within(screen.getByRole('region', { name: 'Hours' })).findByText('Morning')).toBeInTheDocument()
    expect(JSON.parse(lastRead(fake, 'lines').query.get('detail')!)).toEqual({ screen: 'app.orders', record: 1, by: 'parent' })
  })

  it('the column that links to the parent is omitted in its rows, unless it is the only one', async () => {
    const fake = setup()
    const columns = (id: string, list: string[]) => void ((fake.entry(id).definition as unknown as { list: { columns: string[] } }).list.columns = list)
    columns('app.lines', ['parent', 'name'])
    columns('app.hours', ['id', 'number'])
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await open('First'))
    const lines = await screen.findByRole('region', { name: 'Order lines' })
    expect(await within(lines).findByRole('button', { name: 'Bolt' })).toBeInTheDocument()
    expect(within(lines).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['name'])
    const hours = screen.getByRole('region', { name: 'Hours' })
    await waitFor(() => expect(hours.querySelector('td[data-column=number]')).not.toBeNull())
  })

  it('a row opens its own form with a way back, and what was typed in the parent is not lost', async () => {
    renderApp(setup())
    const user = userEvent.setup()
    await user.click(await open('First'))
    const field = await screen.findByLabelText(/^name/)
    await user.type(field, ' edited')
    await user.click(await screen.findByRole('button', { name: 'Bolt' }))
    expect(await screen.findByRole('form', { name: /Lines · #1/ })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: /Orders/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Back to Orders' }))
    expect(within(screen.getByRole('form', { name: /Orders · #1/ })).getByLabelText(/^name/)).toHaveValue('First edited')
  })

  it('on opening a row, the sheet below releases the camera', async () => {
    const stopped = vi.fn()
    class Media {
      constructor(readonly tracks: unknown[]) {}
      getTracks = () => this.tracks
      getVideoTracks = () => this.tracks
      getAudioTracks = () => []
    }
    vi.stubGlobal('MediaStream', Media)
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => new Media([{ kind: 'video', stop: stopped, getSettings: () => ({}) }]), enumerateDevices: async () => [] } })
    try {
      const fake = setup()
      ;(fake.entry('app.orders').definition as unknown as { fields: unknown[] }).fields.push({ name: 'picture', label: 'Picture', type: 'photo' })
      renderApp(fake)
      const user = userEvent.setup()
      await user.click(await open('First'))
      await user.click(await screen.findByRole('button', { name: 'Take photo' }))
      await screen.findByRole('button', { name: 'Take' })
      expect(stopped).not.toHaveBeenCalled()
      await user.click(await screen.findByRole('button', { name: 'Bolt' }))
      await screen.findByRole('form', { name: /Lines · #1/ })
      expect(stopped).toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Back to Orders' }))
      expect(screen.getByRole('button', { name: 'Take photo' })).toBeEnabled()
      expect(screen.queryByRole('button', { name: 'Take' })).toBeNull()
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'mediaDevices')
    }
  })

  it('a new row already comes linked to the record, and on saving it the detail shows it', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await open('First'))
    await user.click(await screen.findByRole('button', { name: 'New: Order lines' }))
    const form = await screen.findByRole('form', { name: 'New: Lines' })
    await user.type(await within(form).findByLabelText(/^name/), 'Washer')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await within(await screen.findByRole('region', { name: 'Order lines' })).findByText('Washer')).toBeInTheDocument()
    expect(fake.tables.lines!.at(-1)).toMatchObject({ name: 'Washer', parent: 1 })
    // And by number too.
    await user.click(screen.getByRole('button', { name: 'New: Hours' }))
    const hours = await screen.findByRole('form', { name: 'New: Hours' })
    await user.type(await within(hours).findByLabelText(/^name/), 'Night')
    await user.click(within(hours).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.hours!.at(-1)).toMatchObject({ name: 'Night', number: 1 }))
  })

  it('an unsaved record shows none and, once saved, stays open to capture them', async () => {
    renderApp(setup())
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New' }))
    expect(await screen.findByText('Save the record to capture its related rows.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Order lines' })).toBeNull()
    await user.type(await screen.findByLabelText(/^name/), 'Third')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('form', { name: /Orders · #3/ })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Order lines' })).toBeInTheDocument()
  })

  it('a child screen that is not granted is omitted, and where one cannot create there is no button', async () => {
    const fake = setup()
    fake.entry('app.hours').granted = false
    fake.entry('app.lines').denied = ['action:app.lines.create' as never]
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await open('First'))
    expect(await screen.findByRole('region', { name: 'Order lines' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Hours' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New: Order lines' })).toBeNull()
  })

  it('they go below, to the right or to the left of the form, as the screen declares', async () => {
    const { container, unmount } = renderApp(setup({ details_position: 'right' }))
    const user = userEvent.setup()
    await user.click(await open('First'))
    await screen.findByRole('region', { name: 'Order lines' })
    expect(container.querySelector('.record-panel')).toHaveClass('details-right')
    unmount()
    const second = renderApp(setup())
    await user.click(await open('First'))
    await screen.findByRole('region', { name: 'Order lines' })
    expect(second.container.querySelector('.record-panel')).toHaveClass('details-below')
  })
})

describe('brought columns, tree and full text', () => {
  const setup = () => {
    const fake = engineWith(
      {
        name: 'tasks',
        fields: [name, relation('place', 'places'), relation('parent', 'tasks')],
        columns: ['name', 'city', 'size'],
        list: { hierarchy: 'parent', wrap: ['name'], order: { column: 'id', dir: 'asc' }, totals: [] },
        extra: { joins: [{ via: 'place', columns: [{ name: 'city', field: 'name', label: 'City' }, { name: 'size', field: 'size' }] }] },
      },
      { name: 'places', fields: [name, { name: 'size', label: 'Size', type: 'choice', options: ['small', 'large'] }], columns: ['name'] },
    )
    fake.insert('places', { name: 'Lima', size: 'small' })
    fake.insert('places', { name: 'Accra', size: 'large' })
    fake.insert('tasks', { name: 'Root', place: 1 })
    fake.insert('tasks', { name: 'Child', place: 2, parent: 1 })
    fake.insert('tasks', { name: 'Grandchild', parent: 2 })
    fake.insert('tasks', { name: 'Loose' })
    return fake
  }

  it('they show with their label and value, sort and filter by their type, and are not in the form', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    expect(await screen.findByText('Lima')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'City' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'City' }))
    await waitFor(() => expect(lastRead(fake, 'tasks').query.get('order')).toBe('city'))
    await waitFor(() => expect(rows().at(-1)).toContain('Lima'))
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    await user.selectOptions(screen.getByLabelText('Field'), 'size')
    await user.selectOptions(screen.getByLabelText('Value'), 'large')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(JSON.parse(lastRead(fake, 'tasks').query.get('filter')!)).toEqual([{ field: 'size', op: 'eq', value: 'large' }])
    await user.click(screen.getByRole('button', { name: 'Child' }))
    const form = await screen.findByRole('form', { name: /tasks · #2/ })
    expect(within(form).queryByText('City')).toBeNull()
  })

  it('the one the user denied is omitted and named', async () => {
    const fake = setup()
    fake.entry('app.places').denied = ['field:app.places.size' as never]
    renderApp(fake)
    expect(await screen.findByText('Lima')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Size' })).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent('Withheld, not shown in the list: Size')
  })

  it('if the denied one has no label in view, it says something is reserved without its technical name', async () => {
    const fake = setup()
    fake.entry('app.places').denied = ['field:app.places.size' as never]
    for (const field of (fake.entry('app.places').definition as unknown as { fields: Array<{ name: string; label?: string }> }).fields) if (field.name === 'size') delete field.label
    renderApp(fake)
    expect(await screen.findByText('Lima')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Withheld, not shown in the list: other data')
    expect(document.body).not.toHaveTextContent(/\bsize\b/)
  })

  it('the tree indents by level and collapses; without the parent field it is not offered', async () => {
    const fake = setup()
    const { unmount } = renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('Root')
    expect(screen.queryByRole('button', { name: 'Collapse' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Tree' }))
    const levels = () => screen.getAllByRole('row').slice(1).map((r) => r.getAttribute('data-level'))
    expect(levels()).toEqual(['0', '1', '2', '0'])
    await user.click(screen.getAllByRole('button', { name: 'Collapse' })[1]!)
    expect(levels()).toEqual(['0', '1', '0'])
    expect(screen.queryByText('Grandchild')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    expect(levels()).toEqual(['0', '1', '2', '0'])
    unmount()
    fake.entry('app.tasks').denied = ['field:app.tasks.parent' as never]
    renderApp(fake)
    await screen.findByText('Root')
    expect(screen.queryByRole('button', { name: 'Tree' })).toBeNull()
  })

  it('a column with `wrap` is marked to be shown in full and the others are not', async () => {
    renderApp(setup())
    const cell = (await screen.findByText('Root')).closest('td')!
    expect(cell).toHaveClass('wrap')
    expect((await screen.findByText('Lima')).closest('td')).not.toHaveClass('wrap')
  })
})

describe('validity', () => {
  const setup = () => {
    const fake = engineWith({ name: 'papers', fields: [name, { name: 'due', type: 'date', expires: { notice_days: 10 } }], columns: ['name', 'due'], list: { order: { column: 'id', dir: 'asc' } } })
    fake.insert('papers', { name: 'Old', due: day(-1) })
    fake.insert('papers', { name: 'Today', due: day(0) })
    fake.insert('papers', { name: 'Tomorrow', due: day(1) })
    fake.insert('papers', { name: 'Soon', due: day(10) })
    fake.insert('papers', { name: 'Later', due: day(11) })
    fake.insert('papers', { name: 'None' })
    return fake
  }

  it('the expired date and the one about to expire carry their color and text; the current and the empty one do not', async () => {
    renderApp(setup())
    await screen.findByText('Old')
    const chips = screen.getAllByRole('row').slice(1).map((r) => r.querySelector('[data-expiry]'))
    expect(chips.map((c) => c?.getAttribute('data-expiry') ?? null)).toEqual(['expired', 'expiring', 'expiring', 'expiring', null, null])
    expect(chips.map((c) => c?.textContent ?? null)).toEqual(['Expired', 'Expires today', 'Expires tomorrow', 'Expires in 10 days', null, null])
  })

  it('the validity filter sends the condition with the caller\'s day', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('Old')
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    await user.selectOptions(screen.getByLabelText('Field'), 'due')
    await user.selectOptions(screen.getByLabelText('Condition'), 'validity')
    await user.selectOptions(screen.getByLabelText('Value'), 'expired')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(rows()[0]).toContain('Old')
    const sent = lastRead(fake, 'papers').query
    expect(JSON.parse(sent.get('filter')!)).toEqual([{ field: 'due', op: 'validity', value: 'expired' }])
    expect(sent.get('today')).toBe(day(0))
    expect(screen.getByText(/expiry: Expired/)).toBeInTheDocument()
  })

  it('the form warns under the field and does not prevent saving', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await open('Old'))
    const form = await screen.findByRole('form', { name: /papers · #1/ })
    expect(within(form).getByText('Expired')).toBeInTheDocument()
    fireEvent.change(await within(form).findByLabelText('due'), { target: { value: day(20) } })
    expect(within(form).queryByText('Expired')).toBeNull()
  })
})

describe('near a point', () => {
  const setup = () => {
    const fake = engineWith({ name: 'sites', fields: [name, { name: 'at', type: 'location' }], columns: ['name', 'at'], list: { order: { column: 'name', dir: 'asc' } } })
    fake.insert('sites', { name: 'A far', at: '19.5,-99.1' })
    fake.insert('sites', { name: 'B near', at: '19.401,-99.1,5' })
    fake.insert('sites', { name: 'C nowhere' })
    return fake
  }
  const geolocation = { getCurrentPosition: vi.fn() }
  const language = vi.spyOn(navigator, 'language', 'get')
  beforeEach(() => {
    geolocation.getCurrentPosition.mockReset()
    language.mockReturnValue('en-CA')
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })
  })
  afterEach(() => {
    delete (navigator as { geolocation?: unknown }).geolocation
  })

  it('a typed point sorts by proximity with its distance, the radius trims and removing it restores the previous order', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    await user.type(screen.getByLabelText('Latitude'), '95')
    await user.type(screen.getByLabelText('Longitude'), '-99.1')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Latitude goes from -90 to 90')
    await user.clear(screen.getByLabelText('Latitude'))
    await user.type(screen.getByLabelText('Latitude'), '19.4')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(rows()[0]).toContain('B near'))
    expect(rows()[0]).toContain('110 m')
    expect(rows()[1]).toContain('11 km')
    expect(screen.getAllByRole('columnheader').at(-1)).toHaveTextContent('Distance')
    expect(screen.getAllByRole('row').at(-1)!.querySelector('[data-column=distance]')).toHaveTextContent('')
    const sent = lastRead(fake, 'sites').query
    expect(JSON.parse(sent.get('near')!)).toEqual({ field: 'at', lat: 19.4, lng: -99.1 })
    expect(sent.get('order')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Radius'), '1')
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(JSON.parse(lastRead(fake, 'sites').query.get('near')!).radius).toEqual({ value: 1, unit: 'km' })
    // Export carries the same: the proximity with its radius, without a distance column.
    URL.createObjectURL = () => 'blob:1'
    URL.revokeObjectURL = () => undefined
    await user.click(await screen.findByRole('button', { name: /^Export$/ }))
    await user.click(screen.getByRole('button', { name: /^CSV/ }))
    expect(await screen.findByText(/^Rows exported: 1 /)).toBeInTheDocument()
    expect(fake.exported).toEqual([{ list: 'app.sites', body: { format: 'csv', columns: ['name', 'at'], near: { field: 'at', lat: 19.4, lng: -99.1, radius: { value: 1, unit: 'km' } }, language: 'en' } }])
    await user.click(screen.getByRole('button', { name: /Remove the point/ }))
    await waitFor(() => expect(rows()[0]).toContain('A far'))
    expect(screen.queryByRole('columnheader', { name: 'Distance' })).toBeNull()
  })

  it('the position is requested only when touching «near me», and without permission it says so', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    await waitFor(() => expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(1))
    act(() => geolocation.getCurrentPosition.mock.calls[0]![1]({ code: 1, PERMISSION_DENIED: 1 }))
    expect(await screen.findByRole('alert')).toHaveTextContent('does not have location permission')
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    await waitFor(() => expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(2))
    act(() => geolocation.getCurrentPosition.mock.calls[1]![0]({ coords: { latitude: 19.5, longitude: -99.1, accuracy: 12 }, timestamp: Date.parse('2026-11-28T10:00:00Z') }))
    await waitFor(() => expect(JSON.parse(lastRead(fake, 'sites').query.get('near') ?? 'null')).toEqual({ field: 'at', lat: 19.5, lng: -99.1 }))
    await waitFor(() => expect(rows()[0]).toContain('A far'))
  })

  it('the position is given by the device\'s engine if it can, without touching the browser\'s; its rejection is reported as is', async () => {
    const fake = setup()
    fake.devices.location = { rule: 'device_no_permission', message: 'Allow the location in System settings.' }
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Allow the location in System settings.')
    fake.devices.location = { value: '19.4,-99.1,8,2026-11-28T10:00:00Z', at: '2026-11-28T10:00:00Z' }
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    await waitFor(() => expect(rows()[0]).toContain('B near'))
    expect(JSON.parse(lastRead(fake, 'sites').query.get('near')!)).toEqual({ field: 'at', lat: 19.4, lng: -99.1 })
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled()
  })

  it('if the engine gives a place that cannot be read, it says there is no signal', async () => {
    const fake = setup()
    fake.devices.location = { value: 'nowhere', at: '2026-11-28T10:00:00Z' }
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    expect(await screen.findByRole('alert')).not.toHaveTextContent(/TypeError|null|undefined/)
    expect(screen.getByRole('button', { name: 'Near me' })).toBeEnabled()
  })

  it('if it is closed while searching, the late response applies nothing', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    await waitFor(() => expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => geolocation.getCurrentPosition.mock.calls[0]![0]({ coords: { latitude: 19.4, longitude: -99.1, accuracy: 12 }, timestamp: Date.parse('2026-11-28T10:00:00Z') }))
    expect(screen.queryByRole('button', { name: /Remove the point/ })).toBeNull()
    expect(lastRead(fake, 'sites').query.get('near')).toBeNull()
  })

  it('where the engine gives the location (Mac), «near me» takes it from there; if it does not and there is no browser, it says so', async () => {
    delete (navigator as { geolocation?: unknown }).geolocation
    const fake = setup()
    fake.devices.location = { value: '19.4,-99.1,8,2026-11-28T10:00:00Z', at: '2026-11-28T10:00:00Z' }
    const first = renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    await waitFor(() => expect(JSON.parse(lastRead(fake, 'sites').query.get('near')!)).toEqual({ field: 'at', lat: 19.4, lng: -99.1 }))
    first.unmount()
    renderApp(setup())
    await screen.findByText('A far')
    await user.click(screen.getByRole('button', { name: 'Near…' }))
    await user.click(screen.getByRole('button', { name: 'Near me' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This computer cannot give its location')
    expect(screen.getByRole('button', { name: 'Near me' })).toBeEnabled()
  })

  it('if the field is denied with proximity set, the list releases it and is read again', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getAllByRole('button', { name: 'Near this one' })[1]!)
    await waitFor(() => expect(lastRead(fake, 'sites').query.get('near')).not.toBeNull())
    act(() => {
      fake.entry('app.sites').denied = ['field:app.sites.at' as never]
      fake.notify({ tables: [], atoms_changed: true })
    })
    await waitFor(() => expect(lastRead(fake, 'sites').query.get('near')).toBeNull())
    await waitFor(() => expect(rows()[0]).toContain('A far'))
  })

  it('«near this» takes the point from a record, and sorting by a column removes it', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await screen.findByText('A far')
    expect(screen.getAllByRole('button', { name: 'Near this one' })).toHaveLength(2)
    await user.click(screen.getAllByRole('button', { name: 'Near this one' })[1]!)
    await waitFor(() => expect(rows()[0]).toContain('B near'))
    await user.click(screen.getByRole('button', { name: /^name/ }))
    await waitFor(() => expect(lastRead(fake, 'sites').query.get('near')).toBeNull())
    expect(lastRead(fake, 'sites').query.get('order')).toBe('name')
  })

  it('miles belong to whoever uses them', async () => {
    language.mockReturnValue('en-US')
    renderApp(setup())
    const user = userEvent.setup()
    await screen.findByText('A far')
    await user.click(screen.getAllByRole('button', { name: 'Near this one' })[1]!)
    expect(await screen.findByText('6.8 mi')).toBeInTheDocument()
  })
})

describe('suggested record', () => {
  const setup = () => {
    const fake = engineWith(
      {
        name: 'visits',
        fields: [name, { name: 'done', type: 'boolean' }],
        columns: ['name', 'done'],
        extra: { derive: { when: 'done', screen: 'app.followups', title: 'Schedule the follow-up', fields: [{ field: 'name', from: 'name' }, { field: 'kind', value: 'call' }] } },
      },
      // The suggested one also declares a suggestion: it must not chain.
      { name: 'followups', title: 'Follow-ups', fields: [name, { name: 'kind', type: 'choice', options: ['call', 'visit'] }, { name: 'done', type: 'boolean', default: true }], columns: ['name'], extra: { derive: { when: 'done', screen: 'app.visits', fields: [{ field: 'name', from: 'name' }] } } },
    )
    fake.insert('visits', { name: 'Ana', done: false })
    return fake
  }
  const tick = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await open('Ana'))
    const form = await screen.findByRole('form', { name: /visits · #1/ })
    await user.click(await within(form).findByLabelText('done'))
    await user.click(within(form).getByRole('button', { name: 'Save' }))
  }

  it('when the checkbox is turned on the form opens already filled in, and nothing is saved until the user saves it', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await tick(user)
    const dialog = await screen.findByRole('dialog', { name: 'Schedule the follow-up' })
    expect(await within(dialog).findByLabelText(/^name/)).toHaveValue('Ana')
    expect(await within(dialog).findByLabelText('kind')).toHaveValue('call')
    expect(fake.tables.followups ?? []).toHaveLength(0)
    await user.selectOptions(within(dialog).getByLabelText('kind'), 'visit')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(fake.tables.followups).toHaveLength(1)
    expect(fake.tables.followups![0]).toMatchObject({ name: 'Ana', kind: 'visit' })
  })

  it('the Escape that cancels a composition does not close it, and Tab does not leave it', async () => {
    renderApp(setup())
    const user = userEvent.setup()
    await tick(user)
    const dialog = await screen.findByRole('dialog', { name: 'Schedule the follow-up' })
    const typed = await within(dialog).findByLabelText(/^name/)
    fireEvent.keyDown(typed, { key: 'Escape', isComposing: true })
    fireEvent.keyDown(typed, { key: 'Escape', keyCode: 229 })
    expect(dialog).toBeInTheDocument()
    for (let i = 0; i < 12; i += 1) {
      await user.keyboard(i < 6 ? '{Tab}' : '{Shift>}{Tab}{/Shift}')
      expect(dialog.contains(document.activeElement)).toBe(true)
    }
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('discarding it writes nothing, and saving the record again does not suggest it again', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await tick(user)
    await user.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fake.tables.followups ?? []).toHaveLength(0)
    await user.click(await open('Ana'))
    const form = await screen.findByRole('form', { name: /visits · #1/ })
    await user.type(await within(form).findByLabelText(/^name/), ' Ruiz')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Ana Ruiz')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('it does not show for someone who cannot create on the other screen', async () => {
    const fake = setup()
    fake.entry('app.followups').denied = ['action:app.followups.create' as never]
    renderApp(fake)
    await tick(userEvent.setup())
    expect(await screen.findByText('Record #1 saved.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('own panel at the foot of the list', () => {
  const setup = (screenName: string) => {
    const fake = engineWith({ name: screenName, fields: [name], columns: ['name'], extra: { panel: true } })
    fake.insert(screenName, { name: 'North' })
    return fake
  }

  it('it is found by being next to its screen and receives what is checked in the list', async () => {
    const fake = setup('docks')
    renderApp(fake)
    const user = userEvent.setup()
    expect(await screen.findByText('panel of app.docks:')).toBeInTheDocument()
    await user.click(await screen.findByRole('checkbox', { name: /1/ }))
    expect(await screen.findByText('panel of app.docks: 1 North')).toBeInTheDocument()
    const before = reads(fake, 'docks').length
    await user.click(screen.getByRole('button', { name: 'reread' }))
    await waitFor(() => expect(reads(fake, 'docks').length).toBeGreaterThan(before))
  })

  it('if it fails, the list continues; if it is not there, it says so with its path', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { unmount } = renderApp(setup('broken'))
    expect(await screen.findByText('kaboom in the panel')).toBeInTheDocument()
    expect(await screen.findByText('North')).toBeInTheDocument()
    unmount()
    renderApp(setup('absent'))
    expect(await screen.findByText(/app\/screens\/absent\/Panel\.tsx/)).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

describe('pending items in the menu', () => {
  const setup = () => {
    const fake = engineWith(
      { name: 'inbox', title: 'Inbox', fields: [name], columns: ['name'] },
      { name: 'papers', title: 'Papers', fields: [name, { name: 'due', type: 'date', expires: {} }], columns: ['name', 'due'], list: { filter: [{ field: 'name', op: 'ne', value: 'draft' }] }, extra: { pending: { field: 'due', due: true } } },
      { name: 'idle', title: 'Idle', fields: [name, { name: 'open', type: 'boolean' }], columns: ['name'], extra: { pending: { field: 'open', equals: true } } },
    )
    fake.insert('papers', { name: 'Old', due: day(-3) })
    fake.insert('papers', { name: 'draft', due: day(-3) })
    fake.insert('papers', { name: 'Later', due: day(90) })
    return fake
  }

  it('the number shows next to its screen, at 0 nothing shows, and it updates with the changes', async () => {
    const fake = setup()
    renderApp(fake)
    expect(await screen.findByRole('button', { name: 'Pending: 1' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Pending/ })).toHaveLength(1)
    expect(fake.requests.find((r) => r.path.endsWith('/home'))!.query.get('today')).toBe(day(0))
    act(() => {
      fake.insert('papers', { name: 'Older', due: day(-9) })
      fake.insert('idle', { name: 'x', open: true })
      fake.notify({ tables: ['papers', 'idle'] })
    })
    expect(await screen.findByRole('button', { name: 'Pending: 2' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Pending: 1' })).toBeInTheDocument()
  })

  it('on touching it the list opens with that condition, which the user can remove; from the menu the usual one opens', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Pending: 1' }))
    expect(await screen.findByRole('heading', { name: 'Papers' })).toBeInTheDocument()
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(JSON.parse(lastRead(fake, 'papers').query.get('filter')!)).toEqual([{ field: 'due', op: 'validity', value: 'attention' }])
    await user.click(screen.getByRole('button', { name: 'Remove filter' }))
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(screen.getByRole('link', { name: /Inbox/ }))
    await screen.findByRole('heading', { name: 'Inbox' })
    await user.click(screen.getByRole('link', { name: /Papers/ }))
    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'Remove filter' })).toBeNull()
  })

  it('touching the pending items of the open screen filters its list without closing what is being typed', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: /Papers/ }))
    await screen.findByRole('heading', { name: 'Papers' })
    await user.click(screen.getByRole('button', { name: 'New' }))
    const typed = await within(await screen.findByRole('form', { name: /New: Papers/ })).findByLabelText(/^name/)
    await user.type(typed, 'half typed')
    await user.click(screen.getByRole('button', { name: 'Pending: 1' }))
    await waitFor(() => expect(JSON.parse(lastRead(fake, 'papers').query.get('filter') ?? 'null')).toEqual([{ field: 'due', op: 'validity', value: 'attention' }]))
    expect(typed).toBeInTheDocument()
    expect(typed).toHaveValue('half typed')
  })

  it('above 99 it is written 99+; without the capability it is not requested, and if it fails it says so', async () => {
    const many = setup()
    for (let i = 0; i < 120; i++) many.insert('papers', { name: `n${i}`, due: day(-1) })
    const first = renderApp(many)
    expect(await screen.findByRole('button', { name: 'Pending: 121' })).toHaveTextContent('99+')
    first.unmount()
    const old = setup()
    old.capabilities = old.capabilities.filter((c) => c !== 'screen-pieces')
    const second = renderApp(old)
    await screen.findByRole('link', { name: /Papers/ })
    expect(old.requests.some((r) => r.path.endsWith('/home'))).toBe(false)
    second.unmount()
    const broken = setup()
    broken.homeFailure = { status: 500, code: 'internal_error', message: 'no count' }
    renderApp(broken)
    expect(await screen.findByText('The pending items could not be counted.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pending/ })).toBeNull()
  })
})

/** The next create goes through, but its response does not arrive. */
function loseAnswer(fake: FakeEngine) {
  const real = fake.fetch
  let lost = false
  Object.assign(fake, {
    fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
      const response = await real(i, init)
      if (lost || init?.method !== 'POST' || !String(i).endsWith('/records')) return response
      lost = true
      throw new TypeError('Failed to fetch')
    },
  })
}

describe('a create whose response was lost', () => {
  const setup = () => engineWith({ name: 'parts', title: 'Parts', fields: [name, { name: 'note', label: 'note', type: 'text' }, { name: 'place', label: 'place', type: 'text' }], columns: ['name'] })
  const form = () => screen.findByRole('form', { name: 'New: Parts' })
  const saveButton = async () => within(await form()).getByRole('button', { name: 'Save' })

  it('saving again does not create another record and carries the same key; another form carries another', async () => {
    const fake = setup()
    loseAnswer(fake)
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New' }))
    await user.type(await within(await form()).findByLabelText(/^name/), 'Bolt')
    await user.click(await saveButton())
    await screen.findByRole('alert')
    await user.click(await saveButton())
    await waitFor(() => expect(screen.queryByRole('form', { name: 'New: Parts' })).toBeNull())
    expect(fake.tables.parts).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'New' }))
    await user.type(await within(await form()).findByLabelText(/^name/), 'Bolt')
    await user.click(await saveButton())
    await waitFor(() => expect(fake.tables.parts).toHaveLength(2))
    const keys = fake.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/records')).map((r) => r.headers.get('Idempotency-Key'))
    expect(keys[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('what was changed between the two attempts is applied to the one already created', async () => {
    const fake = setup()
    loseAnswer(fake)
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New' }))
    await user.type(await within(await form()).findByLabelText(/^name/), 'Bolt')
    await user.type(await within(await form()).findByLabelText('note'), 'x')
    await user.click(await saveButton())
    await screen.findByRole('alert')
    await user.clear(within(await form()).getByLabelText('note'))
    await user.type(within(await form()).getByLabelText('place'), 'Dock')
    await user.click(await saveButton())
    await waitFor(() => expect(fake.tables.parts![0]).toMatchObject({ name: 'Bolt', place: 'Dock' }))
    expect(fake.tables.parts).toHaveLength(1)
    expect(fake.tables.parts![0]).not.toHaveProperty('note')
  })

  it('if the one already created can no longer be read, it says it was saved and closes', async () => {
    const fake = setup()
    loseAnswer(fake)
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New' }))
    await user.type(await within(await form()).findByLabelText(/^name/), 'Bolt')
    await user.click(await saveButton())
    await screen.findByRole('alert')
    // Someone else deleted it before the retry.
    fake.tables.parts!.splice(0)
    await user.click(await saveButton())
    expect(await screen.findByText('Record 1 was already saved, but you can no longer open it.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText(/already saved/)).toBeNull()
    expect(fake.tables.parts).toHaveLength(0)
  })

  it('an engine that does not offer it is not sent the key', async () => {
    const fake = setup()
    fake.capabilities = fake.capabilities.filter((c) => c !== 'creations')
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New' }))
    await user.type(await within(await form()).findByLabelText(/^name/), 'Bolt')
    await user.click(await saveButton())
    await waitFor(() => expect(fake.tables.parts).toHaveLength(1))
    expect(fake.requests.find((r) => r.method === 'POST' && r.path.endsWith('/records'))!.headers.get('Idempotency-Key')).toBeNull()
  })
})

describe('capture sequences', () => {
  const sequences = { capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code', 'note'], at_end: 'save', in_series: true }], update: [{ id: 'move', name: 'Move', steps: ['code', 'note'], at_end: 'save', in_series: true }] } }
  const setup = (extra: Record<string, unknown> = sequences) => {
    const fake = engineWith({
      name: 'parts',
      title: 'Parts',
      fields: [{ name: 'code', label: 'Code', type: 'code', required: true }, { name: 'note', label: 'Note', type: 'text' }, { name: 'place', label: 'Place', type: 'text' }, { name: 'picture', label: 'Picture', type: 'app.snap' }, { name: 'weight', label: 'Weight', type: 'reading' }],
      columns: ['code', 'note', 'place'],
      extra,
    })
    fake.atoms.push(atomEntry({ kind: 'field-type', id: 'app.snap', ref: 'field-type:app.snap' as never, definition: { kind: 'field-type', id: 'app.snap', title: 'Snap', base: 'photo' } as never }))
    fake.insert('parts', { code: 'A1', note: 'first' })
    fake.insert('parts', { code: 'B1', note: 'twin one' })
    fake.insert('parts', { code: 'B1', note: 'twin two' })
    return fake
  }
  const added = (fake: FakeEngine) => fake.tables.parts!.slice(3).map(({ code, note, place }) => ({ code, note, place }))
  const start = async (user: ReturnType<typeof userEvent.setup>, label: RegExp) => user.click(await screen.findByRole('button', { name: label }))

  it('a keyboard scanner captures step by step, saves by itself and continues the series counting', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    expect(screen.getByText('Quick add · step 1 of 2')).toBeInTheDocument()
    expect(screen.getByLabelText('Code')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Quick add · step 1 of 2')).toBeInTheDocument()
    await user.keyboard('Z1{Enter}')
    expect(await screen.findByText('Quick add · step 2 of 2')).toBeInTheDocument()
    expect(screen.getByLabelText('Note')).toHaveFocus()
    await user.keyboard('hello{Tab}')
    expect(await screen.findByText('Saved · 1 in this series')).toBeInTheDocument()
    expect(await screen.findByText('Quick add · step 1 of 2')).toBeInTheDocument()
    await user.keyboard('Z2{Enter}')
    await screen.findByText('Quick add · step 2 of 2')
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(added(fake)).toEqual([{ code: 'Z1', note: 'hello', place: undefined }, { code: 'Z2', note: undefined, place: undefined }]))
    expect(await screen.findByText('2 in this series')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel sequence' }))
    expect(screen.queryByText(/Quick add · step/)).toBeNull()
    expect(added(fake)).toHaveLength(2)
  })

  it('what the scanner types while searching or saving is not lost', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code'], at_end: 'save', in_series: true }] } })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    const input = screen.getByLabelText('Code')
    // Three readings stuck together, without waiting for the previous one to be saved.
    for (const code of ['Z1', 'Z2', 'Z3']) {
      fireEvent.change(input, { target: { value: code } })
      fireEvent.keyDown(input, { key: 'Enter' })
    }
    await waitFor(() => expect(added(fake).map((r) => r.code)).toEqual(['Z1', 'Z2', 'Z3']))
  })

  it('a code that already exists is reported without cutting off: it continues, or the existing one is opened', async () => {
    const fake = setup()
    const first = renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('A1{Enter}')
    expect(await screen.findByText('That code is already in the list.')).toBeInTheDocument()
    // The scanner's second pasted terminator does not count it as read.
    await user.keyboard('{Enter}')
    expect(screen.getByText('That code is already in the list.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('Quick add · step 2 of 2')).toBeInTheDocument()
    await user.keyboard('again{Enter}')
    await waitFor(() => expect(added(fake)).toEqual([{ code: 'A1', note: 'again', place: undefined }]))
    first.unmount()

    renderApp(setup())
    await start(user, /Quick add/)
    await user.keyboard('A1{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Open' }))
    expect(await screen.findByRole('form', { name: /Parts · #1/ })).toBeInTheDocument()
  })

  it('with several that already have that code, «Abrir» shows them in the list', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('B1{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Open' }))
    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(JSON.parse(lastRead(fake, 'parts').query.get('filter')!)).toEqual([{ field: 'code', op: 'eq', value: 'B1' }])
  })

  it('if the engine does not save it, the form stays with the error and with what was captured', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['note'], at_end: 'save', in_series: true }] } })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('no code{Enter}')
    const form = await screen.findByRole('form', { name: /New: Parts/ })
    expect(within(form).getByText(/code is required/)).toBeInTheDocument()
    expect(await within(form).findByLabelText('Note')).toHaveValue('no code')
    expect(added(fake)).toHaveLength(0)
  })

  it('by default it ends in the form; with `keep`, the first round fills it in and the others carry it over', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code'], at_end: 'save', in_series: true, keep: ['place'] }] } })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('Z1{Enter}')
    const form = await screen.findByRole('form', { name: /New: Parts/ })
    await user.type(await within(form).findByLabelText('Place'), 'Dock 4')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Quick add · step 1 of 1')).toBeInTheDocument()
    await user.keyboard('Z2{Enter}')
    await waitFor(() => expect(added(fake)).toEqual([{ code: 'Z1', note: undefined, place: 'Dock 4' }, { code: 'Z2', note: undefined, place: 'Dock 4' }]))
  })

  it('a photo step uses its type\'s editor, and what this computer does not capture is left for the form', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code', 'weight', 'picture'] }] } })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('Z1{Enter}')
    expect(await screen.findByText('Quick add · step 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next step' })).toBeDisabled()
    await user.upload(await screen.findByLabelText('Picture', { selector: 'input[type=file]' }), photo('taken.jpg'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next step' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Next step' }))
    expect(await screen.findByText(/does not capture: Weight/)).toBeInTheDocument()
    await user.click(within(await screen.findByRole('form', { name: /New: Parts/ })).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.parts!.at(-1)).toMatchObject({ code: 'Z1', picture: [{ name: 'taken.jpg' }] }))
    expect(fake.files.cancelled).toHaveLength(0)
  })

  it('a series that saves by itself links each round\'s photo, and that of a skipped step or a cancelled sequence is discarded', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code', 'picture'], at_end: 'save', in_series: true }] } })
    renderApp(fake)
    const user = userEvent.setup()
    const takePhoto = async (code: string, name: string) => {
      await user.keyboard(`${code}{Enter}`)
      await screen.findByText('Quick add · step 2 of 2')
      await user.upload(await screen.findByLabelText('Picture', { selector: 'input[type=file]' }), photo(name))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Next step' })).toBeEnabled())
    }
    await start(user, /Quick add/)
    await takePhoto('Z1', 'one.jpg')
    await user.click(screen.getByRole('button', { name: 'Next step' }))
    await screen.findByText('Saved · 1 in this series')
    await takePhoto('Z2', 'skipped.jpg')
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(fake.tables.parts!.slice(3).map((r) => [r.code, ((r.picture ?? []) as Array<{ name: string }>).map((f) => f.name)])).toEqual([['Z1', ['one.jpg']], ['Z2', []]]))
    expect(fake.files.cancelled).toHaveLength(1)
    await screen.findByText('Quick add · step 1 of 2')
    await takePhoto('Z3', 'left.jpg')
    await user.click(screen.getByRole('button', { name: 'Cancel sequence' }))
    const form = await screen.findByRole('form', { name: /New: Parts/ })
    expect(await within(form).findByText('left.jpg')).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(fake.files.cancelled).toHaveLength(2))
  })

  it('cancelling with something captured leaves the form, without the series', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('Z1{Enter}')
    await screen.findByText('Quick add · step 2 of 2')
    await user.click(screen.getByRole('button', { name: 'Cancel sequence' }))
    const form = await screen.findByRole('form', { name: /New: Parts/ })
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(added(fake).map((r) => r.code)).toEqual(['Z1']))
    expect(screen.queryByText(/Quick add · step/)).toBeNull()
  })

  it('update: the first step finds the record and the others change it', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Move/)
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
    await user.keyboard('A1{Enter}')
    expect(await screen.findByText('Move · step 2 of 2')).toBeInTheDocument()
    await user.keyboard('moved{Enter}')
    await waitFor(() => expect(fake.tables.parts![0]).toMatchObject({ code: 'A1', note: 'moved' }))
    expect(fake.tables.parts).toHaveLength(3)
    // The same one again: it is already in this series.
    await screen.findByText('Move · step 1 of 2')
    await user.keyboard('A1{Enter}')
    expect(await screen.findByText('That code is already in this series.')).toBeInTheDocument()
    // With several, the user chooses; the chosen one is left out the next time.
    await user.keyboard('B1{Enter}')
    await user.click(await screen.findByRole('button', { name: 'B1 · twin two' }))
    await screen.findByText('Move · step 2 of 2')
    await user.keyboard('second{Enter}')
    await waitFor(() => expect(fake.tables.parts![2]).toMatchObject({ note: 'second' }))
    await screen.findByText('Move · step 1 of 2')
    await user.keyboard('B1{Enter}')
    expect(await screen.findByText('Move · step 2 of 2')).toBeInTheDocument()
    await user.keyboard('one too{Enter}')
    await waitFor(() => expect(fake.tables.parts![1]).toMatchObject({ note: 'one too' }))
  })

  it.each([['save'], ['form']])('update: skipping a step does not change what the record had (at_end %s)', async (at_end) => {
    const fake = setup({ capture: { update: [{ id: 'move', name: 'Move', steps: ['code', 'note', 'place'], at_end }] } })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Move/)
    await user.keyboard('A1{Enter}')
    await screen.findByText('Move · step 2 of 3')
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    await screen.findByText('Move · step 3 of 3')
    await user.keyboard('Dock 9{Enter}')
    if (at_end === 'form') {
      const form = await screen.findByRole('form', { name: /Parts · #1/ })
      expect(await within(form).findByLabelText('Note')).toHaveValue('first')
      await user.click(within(form).getByRole('button', { name: 'Save' }))
    }
    await waitFor(() => expect(fake.tables.parts![0]).toMatchObject({ code: 'A1', note: 'first', place: 'Dock 9' }))
    expect(fake.requests.find((r) => r.method === 'PATCH')!.body).toMatchObject({ values: { place: 'Dock 9' } })
    expect((fake.requests.find((r) => r.method === 'PATCH')!.body as { values: object }).values).not.toHaveProperty('note')
  })

  it('update: skipping a single-file step, with another already chosen, keeps what was saved', async () => {
    const fake = setup({ capture: { update: [{ id: 'move', name: 'Move', steps: ['code', 'paper', 'note'], at_end: 'save' }] } })
    ;(fake.entry('app.parts').definition as unknown as { fields: unknown[] }).fields.push({ name: 'paper', label: 'Paper', type: 'file' })
    const kept = { id: 'f1', name: 'kept.jpg', type: 'image/jpeg', size: 3, seconds: null, thumbnail: false }
    ;(fake.tables.parts![0] as Record<string, unknown>).paper = [kept]
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Move/)
    await user.keyboard('A1{Enter}')
    await user.upload(await screen.findByLabelText('Paper', { selector: 'input[type=file]' }), photo('new.jpg'))
    await screen.findByText(/Uploaded/)
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    await screen.findByText('Move · step 3 of 3')
    await user.keyboard('moved{Enter}')
    await waitFor(() => expect(fake.tables.parts![0]).toMatchObject({ note: 'moved' }))
    expect((fake.requests.find((r) => r.method === 'PATCH')!.body as { values: object }).values).toEqual({ note: 'moved' })
  })

  it('while one runs another is not started: what is read does not fall into the wrong one', async () => {
    const fake = setup()
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    expect(screen.getByRole('button', { name: /Move/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Cancel sequence' }))
    await start(user, /Move/)
    expect(screen.getByText('Move · step 1 of 2')).toBeInTheDocument()
  })

  it('a field denied only on that record stays reserved, not empty', async () => {
    const fake = setup({ capture: { update: [{ id: 'move', name: 'Move', steps: ['code', 'place'] }] } })
    const real = fake.fetch
    Object.assign(fake, {
      fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
        const response = await real(i, init)
        if (init?.method && init.method !== 'GET') return response
        if (!String(i).endsWith('/records/1')) return response
        const body = (await response.json()) as { record: Record<string, unknown> }
        delete body.record.note
        return new Response(JSON.stringify({ record: body.record, denied_fields: ['note'] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Move/)
    await user.keyboard('A1{Enter}')
    await screen.findByText('Move · step 2 of 2')
    await user.keyboard('Dock 1{Enter}')
    const form = await screen.findByRole('form', { name: /Parts · #1/ })
    expect(within(form).queryByLabelText('Note')).toBeNull()
    expect(form.querySelector('[data-withheld], .withheld')).not.toBeNull()
  })

  it('a step denied only on that record does not show in its round, and comes back in the next one\'s', async () => {
    const fake = setup({ capture: { update: [{ id: 'move', name: 'Move', steps: ['code', 'note', 'place'], at_end: 'save', in_series: true }] } })
    const real = fake.fetch
    Object.assign(fake, {
      fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
        const response = await real(i, init)
        if ((init?.method && init.method !== 'GET') || !String(i).endsWith('/records/1')) return response
        const body = (await response.json()) as { record: Record<string, unknown> }
        delete body.record.note
        return new Response(JSON.stringify({ record: body.record, denied_fields: ['note'] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    })
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Move/)
    await user.keyboard('A1{Enter}')
    expect(await screen.findByText('Move · step 2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Place', { selector: 'label' })).toBeInTheDocument()
    await user.keyboard('Dock 1{Enter}')
    await waitFor(() => expect(fake.tables.parts![0]).toMatchObject({ note: 'first', place: 'Dock 1' }))
    expect(await screen.findByText('Move · step 1 of 3')).toBeInTheDocument()
  })

  it('if the response of the round that saves by itself is lost, saving in the form does not create another', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code'], at_end: 'save' }] } })
    loseAnswer(fake)
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('Z1{Enter}')
    const form = await screen.findByRole('form', { name: /New: Parts/ })
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/#4 saved|Record 4|saved/i, { selector: '[role=status]' })).toBeInTheDocument()
    expect(added(fake).map((r) => r.code)).toEqual(['Z1'])
  })

  it('update: if it is not there, it says so and offers to create it to whoever can', async () => {
    const fake = setup()
    const first = renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Move/)
    await user.keyboard('NEW{Enter}')
    expect(await screen.findByText('“NEW” is not in the list.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add it with this code' }))
    const form = await screen.findByRole('form', { name: /New: Parts/ })
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(added(fake).map((r) => r.code)).toEqual(['NEW']))
    first.unmount()

    const readOnly = setup()
    readOnly.entry('app.parts').denied = ['action:app.parts.create' as never]
    renderApp(readOnly)
    expect(await screen.findByRole('button', { name: /Move/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Quick add/ })).toBeNull()
    await start(user, /Move/)
    await user.keyboard('NEW{Enter}')
    await screen.findByText('“NEW” is not in the list.')
    expect(screen.queryByRole('button', { name: 'Add it with this code' })).toBeNull()
  })

  it('the suggested record opens between one round and the next, and the series continues afterwards', async () => {
    const fake = setup({ capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['code'], at_end: 'save', in_series: true }] }, derive: { when: 'checked', screen: 'app.other', fields: [{ field: 'name', from: 'code' }] } })
    const parts = fake.entry('app.parts').definition as unknown as { fields: unknown[] }
    parts.fields.push({ name: 'checked', label: 'Checked', type: 'boolean', default: true })
    const other = engineWith({ name: 'other', title: 'Other', fields: [name], columns: ['name'] })
    fake.atoms.push(other.entry('app.other'))
    renderApp(fake)
    const user = userEvent.setup()
    await start(user, /Quick add/)
    await user.keyboard('Z1{Enter}')
    const dialog = await screen.findByRole('dialog', { name: 'Also record this in Other?' })
    await user.click(within(dialog).getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(screen.getByLabelText('Code')).toHaveFocus())
    await user.keyboard('Z2{Enter}')
    await waitFor(() => expect(added(fake).map((r) => r.code)).toEqual(['Z1', 'Z2']))
  })
})
