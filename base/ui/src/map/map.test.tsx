import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineError, MAP_CAPABILITY } from '../../../sdk'
import type { FakeEngine } from '../../../testing/fake-engine'
import { fakes, resetFakes } from '../../../testing/fake-maplibre'
import { renderApp } from '../../../testing/render'
import { engineWith } from '../../../testing/screens'
import { App } from '../App'
import { STYLE_WAIT_MS } from './MapCanvas'
import { buildCatalog } from '../i18n/catalog'

// The `location` field map with a fake MapLibre: what is shown, how a point is set, the background notice and its failures.
vi.mock('maplibre-gl', () => import('../../../testing/fake-maplibre'))

const PLACE = '19.432608,-99.133209'
const FREE = 'https://tiles.openfreemap.org/styles/liberty'

function setup(options: { value?: string | null; fields?: string[]; extra?: Record<string, unknown>; map?: boolean; accepted?: boolean } = {}): FakeEngine {
  const places = options.fields ?? ['place']
  const fake = engineWith(
    { name: 'sites', title: 'Sites', fields: [{ name: 'name', label: 'Name', type: 'text' }, ...places.map((name) => ({ name, label: name, type: 'location' }))], columns: ['name'], extra: options.extra },
    { name: 'other', title: 'Other', fields: [{ name: 'name', label: 'Name', type: 'text' }], columns: ['name'] },
  )
  if (options.map !== false) fake.capabilities.push(MAP_CAPABILITY)
  if (options.accepted) fake.map.accepted.add('tiles.openfreemap.org')
  fake.insert('sites', { name: 'Yard', ...Object.fromEntries(places.map((p) => [p, options.value === undefined ? PLACE : options.value])) })
  return fake
}
const openRow = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: /Yard|#1|^1$/ }))
async function open(fake: FakeEngine, language = 'en') {
  const user = userEvent.setup()
  const view = renderApp(fake, { language })
  await openRow(user)
  return { user, ...view }
}
const theMap = async () => {
  await waitFor(() => expect(fakes.maps.filter((m) => !m.removed).length).toBeGreaterThan(0))
  return fakes.maps.filter((m) => !m.removed).at(-1)!
}
const input = (name = 'place') => screen.getByLabelText<HTMLInputElement>(name)
const step = () => document.querySelector('[data-map]')?.getAttribute('data-map')
const message = () => document.querySelector('[data-map-message]')?.getAttribute('data-map-message') ?? null
const reads = (fake: FakeEngine) => fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/map')).length
const accepts = (fake: FakeEngine) => fake.requests.filter((r) => r.path.endsWith('/map/accept')).map((r) => r.body)
const writes = (fake: FakeEngine) => fake.requests.filter((r) => /\/records/.test(r.path) && r.method !== 'GET')

beforeEach(resetFakes)
afterEach(() => vi.useRealTimers())

describe('the map is shown', () => {
  it('with a value, its marker at zoom 15; the control and "Open in map" remain', async () => {
    await open(setup())
    const map = await theMap()
    expect([map.center, map.zoom]).toEqual([{ lng: -99.133209, lat: 19.432608 }, 15])
    expect(fakes.markers.map((m) => [m.at, m.draggable, m.map])).toEqual([[{ lng: -99.133209, lat: 19.432608 }, true, map]])
    expect(input()).toHaveValue('19.432608, -99.133209')
    expect(screen.getByRole('link', { name: 'Open in maps' })).toBeInTheDocument()
  })

  it('without a value or badly written, the world without a marker', async () => {
    const { unmount } = await open(setup({ value: null }))
    const map = await theMap()
    expect([map.center, map.zoom, fakes.markers]).toEqual([{ lng: 0, lat: 0 }, 1, []])
    unmount()
    resetFakes()
    await open(setup({ value: '95,0' }))
    await theMap()
    expect(fakes.markers).toEqual([])
  })

  it('without permission to edit it is shown and zooms, but neither tapping nor dropping sets a point', async () => {
    const fake = setup({ extra: { allows: ['create'] } })
    await open(fake)
    const map = await theMap()
    expect(fakes.markers[0]!.draggable).toBe(false)
    act(() => map.fire('click', { lngLat: { lng: 1, lat: 2 } }))
    act(() => fakes.markers[0]!.drop(3, 4))
    expect(input()).toHaveValue('19.432608, -99.133209')
    expect(fakes.markers[0]!.at).toEqual({ lng: -99.133209, lat: 19.432608 })
    expect(map.corners['top-right']!.map((c) => c.kind)).toEqual(['navigation'])
  })

  it('also in a step of a capture sequence', async () => {
    const fake = setup({ extra: { capture: { sequences: [{ id: 'quick', name: 'Quick add', steps: ['place'], at_end: 'save' }] } } })
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: /Quick add/ }))
    const map = await theMap()
    act(() => map.fire('click', { lngLat: { lng: 10.5, lat: 20.25 } }))
    expect(input()).toHaveValue('20.25, 10.5')
    await user.click(screen.getByRole('button', { name: 'Next step' }))
    await waitFor(() => expect(fake.tables.sites!.at(-1)).toMatchObject({ place: '20.25,10.5' }))
  })

  it('an engine without the capability: the field stays as always, with no map or call', async () => {
    const fake = setup({ map: false })
    await open(fake)
    expect(await screen.findByRole('link', { name: 'Open in maps' })).toBeInTheDocument()
    expect(document.querySelector('.map-box')).toBeNull()
    expect([fakes.maps, reads(fake)]).toEqual([[], 0])
  })
})

describe('setting the point', () => {
  it('tapping writes lat,lng with six decimals, without accuracy or time, and nothing is saved until saving', async () => {
    const fake = setup({ value: '19.4,-99.1,12,2026-11-30T10:00:00Z' })
    const { user } = await open(fake)
    const map = await theMap()
    act(() => map.fire('click', { lngLat: { lng: -99.12345678, lat: 19.98765432 } }))
    expect(input()).toHaveValue('19.987654, -99.123457')
    expect(screen.queryByText(/Accuracy/)).toBeNull()
    expect(writes(fake)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.sites![0]).toMatchObject({ place: '19.987654,-99.123457' }))
  })

  it('tapping replaces what was being typed', async () => {
    const { user } = await open(setup({ value: null }))
    const map = await theMap()
    await user.type(input(), 'north of')
    act(() => map.fire('click', { lngLat: { lng: 2, lat: 1 } }))
    expect(input()).toHaveValue('1, 2')
  })

  it('dropping the marker sets the point, without creating it again', async () => {
    await open(setup())
    await theMap()
    act(() => fakes.markers[0]!.drop(-99.5, 19.5))
    expect(input()).toHaveValue('19.5, -99.5')
    expect(fakes.markers).toHaveLength(1)
    expect(fakes.markers[0]!.at).toEqual({ lng: -99.5, lat: 19.5 })
  })

  it('a tap or a marker dropped beyond ±180 is wrapped', async () => {
    await open(setup())
    const map = await theMap()
    act(() => map.fire('click', { lngLat: { lng: 190.5, lat: 1 } }))
    expect(input()).toHaveValue('1, -169.5')
    act(() => fakes.markers[0]!.drop(-541, 2))
    expect(input()).toHaveValue('2, 179')
  })

  it('typing moves the same marker and brings it into view without changing the chosen zoom', async () => {
    await open(setup())
    const map = await theMap()
    map.jumpTo({ zoom: 9 })
    act(() => map.fire('zoomstart', { originalEvent: {} }))
    fireEvent.change(input(), { target: { value: '-33.45, -70.66' } })
    expect([map.center, map.zoom]).toEqual([{ lng: -70.66, lat: -33.45 }, 9])
    // It is already visible: the view does not move.
    fireEvent.change(input(), { target: { value: '-33.451, -70.661' } })
    expect([map.center, map.zoom]).toEqual([{ lng: -70.66, lat: -33.45 }, 9])
    expect(fakes.markers).toHaveLength(1)
    expect(fakes.markers[0]!.at).toEqual({ lng: -70.661, lat: -33.451 })
    fireEvent.change(input(), { target: { value: '' } })
    expect(fakes.markers[0]!.map).toBeNull()
  })

  it('"Use where I am" moves the marker and keeps the zoom; without a point and without having touched the map, it frames at 15', async () => {
    const geolocation = { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 40, longitude: -3, accuracy: 5 }, timestamp: 0 }) }
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })
    try {
      const fake = setup({ value: null })
      fake.capabilities = fake.capabilities.filter((c) => c !== 'devices')
      const { user, unmount } = await open(fake)
      const map = await theMap()
      await user.click(screen.getByRole('button', { name: 'Use where I am' }))
      await waitFor(() => expect([map.center, map.zoom]).toEqual([{ lng: -3, lat: 40 }, 15]))
      unmount()
      resetFakes()
      const again = setup()
      again.capabilities = again.capabilities.filter((c) => c !== 'devices')
      const second = await open(again)
      const moved = await theMap()
      moved.jumpTo({ zoom: 6 })
      act(() => moved.fire('movestart', { originalEvent: {} }))
      await second.user.click(screen.getByRole('button', { name: 'Use where I am' }))
      await waitFor(() => expect([moved.center, moved.zoom]).toEqual([{ lng: -3, lat: 40 }, 6]))
    } finally {
      delete (navigator as { geolocation?: unknown }).geolocation
    }
  })

  it('on resize it frames again, unless the person already moved the map', async () => {
    let resized = () => {}
    class Observer {
      constructor(callback: () => void) {
        resized = callback
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', Observer)
    try {
      await open(setup())
      const map = await theMap()
      const box = document.querySelector<HTMLElement>('.map-canvas')!
      const size = (width: number) => {
        Object.defineProperties(box, { clientWidth: { configurable: true, value: width }, clientHeight: { configurable: true, value: 320 } })
        act(resized)
      }
      map.jumpTo({ center: [0, 0], zoom: 3 })
      size(400)
      expect([map.center.lng, map.zoom, map.resize.mock.calls.length]).toEqual([-99.133209, 15, 1])
      act(() => map.fire('movestart', { originalEvent: {} }))
      map.jumpTo({ center: [0, 0], zoom: 3 })
      size(500)
      expect([map.center.lng, map.zoom, map.resize.mock.calls.length]).toEqual([0, 3, 2])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('the background notice', () => {
  it('before accepting it names who draws it and no style is requested; "View map" saves the acceptance and requests it', async () => {
    const fake = setup()
    const { user } = await open(fake)
    const map = await theMap()
    expect(await screen.findByText(/drawn by OpenFreeMap.*IP address/)).toBeInTheDocument()
    expect(map.styles).toEqual([{ version: 8, sources: {}, layers: [] }])
    expect(() => map.options.transformRequest(FREE)).toThrow()
    await user.click(screen.getByRole('button', { name: 'See map' }))
    await waitFor(() => expect(map.urls).toEqual([FREE]))
    expect(accepts(fake)).toEqual([{ host: 'tiles.openfreemap.org' }])
    expect(screen.queryByText(/drawn by/)).toBeNull()
    expect(message()).toBeNull()
  })

  it('once accepted it no longer asks, not even in another window', async () => {
    const fake = setup({ accepted: true })
    await open(fake)
    const map = await theMap()
    await waitFor(() => expect(map.urls).toEqual([FREE]))
    expect(screen.queryByText(/drawn by/)).toBeNull()
  })

  it('"Not now" leaves the point over the empty box, saves nothing and asks again when the screen is reopened', async () => {
    const fake = setup()
    const { user } = await open(fake)
    await user.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(message()).toBe('not_now')
    expect(fakes.markers.at(-1)!.map).not.toBeNull()
    expect(accepts(fake)).toEqual([])
    // Another card of the same open screen does not ask again.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await openRow(user)
    await waitFor(() => expect(message()).toBe('not_now'))
    // The screen is closed and opened again.
    await user.click(screen.getByRole('link', { name: 'Other' }))
    await user.click(screen.getByRole('link', { name: 'Sites' }))
    await openRow(user)
    expect(await screen.findByRole('button', { name: 'See map' })).toBeInTheDocument()
    expect(fakes.maps.flatMap((m) => m.urls)).toEqual([])
  })

  it('the engine is read on every mount: another provider asks again and a turned-off one is not requested', async () => {
    const fake = setup({ accepted: true })
    const { user } = await open(fake)
    await waitFor(() => expect(step()).toBe('see'))
    const before = reads(fake)
    fake.map.provider = 'maptiler'
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await openRow(user)
    expect(await screen.findByText(/drawn by MapTiler/)).toBeInTheDocument()
    expect(reads(fake)).toBe(before + 1)
    expect((await theMap()).urls).toEqual([])
    fake.map.off = true
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await openRow(user)
    await waitFor(() => expect(message()).toBe('off'))
    expect((await theMap()).urls).toEqual([])
  })

  it('the owner changed provider with the notice in view (409): the new one\'s notice comes up, without a background', async () => {
    const fake = setup()
    const { user } = await open(fake)
    const button = await screen.findByRole('button', { name: 'See map' })
    fake.map.provider = 'maptiler'
    await user.click(button)
    expect(await screen.findByText(/drawn by MapTiler/)).toBeInTheDocument()
    expect([(await theMap()).urls, [...fake.map.accepted], screen.queryByRole('alert')]).toEqual([[], [], null])
    await user.click(screen.getByRole('button', { name: 'See map' }))
    await waitFor(async () => expect((await theMap()).urls).toEqual(['https://api.maptiler.com/maps/streets-v4/style.json?key=fake']))
    expect(accepts(fake)).toEqual([{ host: 'tiles.openfreemap.org' }, { host: 'api.maptiler.com' }])
  })

  it('if the acceptance is not saved, it says so and the background is not loaded', async () => {
    const fake = setup()
    fake.map.acceptFailure = { status: 500, code: 'internal_error', message: 'boom' }
    const { user } = await open(fake)
    await user.click(await screen.findByRole('button', { name: 'See map' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    expect((await theMap()).urls).toEqual([])
    fake.map.acceptFailure = null
    await user.click(screen.getByRole('button', { name: 'See map' }))
    await waitFor(async () => expect((await theMap()).urls).toEqual([FREE]))
  })

  it('two maps of one screen answer together', async () => {
    const fake = setup({ fields: ['place', 'depot'] })
    const { user } = await open(fake)
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'See map' })).toHaveLength(2))
    await user.click(screen.getAllByRole('button', { name: 'Not now' })[0]!)
    expect([...document.querySelectorAll('[data-map-message]')].map((m) => m.getAttribute('data-map-message'))).toEqual(['not_now', 'not_now'])
    await user.click(screen.getByRole('link', { name: 'Other' }))
    await user.click(screen.getByRole('link', { name: 'Sites' }))
    await openRow(user)
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'See map' })).toHaveLength(2))
    await user.click(screen.getAllByRole('button', { name: 'See map' })[1]!)
    await waitFor(() => expect(fakes.maps.filter((m) => !m.removed).map((m) => m.urls)).toEqual([[FREE], [FREE]]))
    expect(accepts(fake)).toHaveLength(1)
  })
})

describe('without a background the card carries on', () => {
  it('the engine does not answer: it says so, without notice or style, and the card is edited and saved', async () => {
    const fake = setup()
    fake.map.failure = { status: 500, code: 'internal_error', message: 'boom' }
    const { user } = await open(fake)
    await waitFor(() => expect(message()).toBe('failed'))
    const map = await theMap()
    expect(map.urls).toEqual([])
    act(() => map.fire('click', { lngLat: { lng: 5, lat: 6 } }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.sites![0]).toMatchObject({ place: '6,5' }))
  })

  it('a style that does not arrive leaves the point over the empty box and says so; a single tile does not remove the background', async () => {
    await open(setup({ accepted: true }))
    const map = await theMap()
    await waitFor(() => expect(map.urls).toEqual([FREE]))
    act(() => map.fire('error', { error: new Error('503') }))
    expect(message()).toBe('unreachable')
    expect(map.styles.at(-1)).toEqual({ version: 8, sources: {}, layers: [] })
    expect(fakes.markers[0]!.map).toBe(map)
    act(() => map.fire('style.load'))
    expect(message()).toBe('unreachable')
  })

  it('with the style in place, a tile error changes nothing', async () => {
    await open(setup({ accepted: true }))
    const map = await theMap()
    await waitFor(() => expect(map.urls).toEqual([FREE]))
    act(() => map.fire('style.load'))
    act(() => map.fire('error', { error: new Error('404') }))
    expect([message(), map.styles.at(-1)]).toEqual([null, FREE])
  })

  it('a provider that stays silent is reported after 15 s, and if it finally arrives the notice is removed', async () => {
    const { user } = await open(setup())
    const map = await theMap()
    const button = await screen.findByRole('button', { name: 'See map' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.click(button)
    for (let i = 0; i < 50 && map.urls.length === 0; i += 1) await act(async () => void (await new Promise((r) => setImmediate(r))))
    expect(map.urls).toEqual([FREE])
    act(() => void vi.advanceTimersByTime(STYLE_WAIT_MS - 1))
    expect(message()).toBeNull()
    act(() => void vi.advanceTimersByTime(1))
    expect(message()).toBe('unreachable')
    act(() => map.fire('style.load'))
    expect(message()).toBeNull()
    vi.useRealTimers()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('without WebGL: the point over the empty box, it says so and the card is edited and saved', async () => {
    fakes.webgl = false
    const fake = setup()
    const { user } = await open(fake)
    await waitFor(() => expect(message()).toBe('no_canvas'))
    expect(document.querySelectorAll('[data-map-marker]')).toHaveLength(1)
    // A background that cannot be drawn is not asked about.
    expect(screen.queryByRole('button', { name: 'See map' })).toBeNull()
    fireEvent.change(input(), { target: { value: '7, 8' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.sites![0]).toMatchObject({ place: '7,8' }))
  })

  it('the map only allows requesting from the current provider\'s server', async () => {
    await open(setup({ accepted: true }))
    const map = await theMap()
    await waitFor(() => expect(map.urls).toEqual([FREE]))
    expect(map.options.transformRequest('https://tiles.openfreemap.org/planet')).toEqual({ url: 'https://tiles.openfreemap.org/planet' })
    expect(() => map.options.transformRequest('https://elsewhere.example/tile')).toThrow()
  })
})

describe('language and direction', () => {
  it('the controls go on the right; in Arabic, on the left, with the map not mirrored and the attribution always present', async () => {
    const { unmount } = await open(setup())
    const map = await theMap()
    const kinds = (m: typeof map) => Object.fromEntries(Object.entries(m.corners).map(([corner, list]) => [corner, list.map((c) => c.kind)]))
    expect(kinds(map)).toEqual({ 'top-right': ['navigation'], 'top-left': [], 'bottom-right': ['attribution'], 'bottom-left': [] })
    expect(map.corners['bottom-right']![0]!.options).toEqual({ compact: true })
    unmount()
    resetFakes()
    await open(setup(), 'ar')
    const arabic = await theMap()
    expect(kinds(arabic)).toEqual({ 'top-right': [], 'top-left': ['navigation'], 'bottom-right': [], 'bottom-left': ['attribution'] })
    expect(document.querySelector('.map-canvas')).toHaveAttribute('dir', 'ltr')
    const t = buildCatalog().ar!
    expect(screen.getByTitle(t['map.zoom_in']!)).toBeInTheDocument()
    expect(arabic.canvas).toHaveAttribute('aria-label', t['map.title'])
  })

  it('when changing language with the map open they are repositioned and relabeled, without remounting the map', async () => {
    const fake = setup()
    const client = fake.client('en')
    const user = userEvent.setup()
    window.location.hash = ''
    const { rerender } = render(<App client={client} appId={fake.appId} preferredLanguages={['en']} />)
    await openRow(user)
    const map = await theMap()
    expect(within(map.options.container).getByTitle('Zoom in')).toBeInTheDocument()
    rerender(<App client={client} appId={fake.appId} preferredLanguages={['ar']} />)
    const t = buildCatalog().ar!
    await waitFor(() => expect(map.corners['top-left']!.map((c) => c.kind)).toEqual(['navigation']))
    expect(fakes.maps).toEqual([map])
    for (const key of ['map.zoom_in', 'map.zoom_out', 'map.attribution']) expect(within(map.options.container).getByTitle(t[key]!)).toBeInTheDocument()
  })

  it('every map text is in the six languages, with its placeholders', () => {
    const catalog = buildCatalog()
    const keys = Object.keys(catalog.es!).filter((k) => k.startsWith('map.')).sort()
    expect(keys).toHaveLength(13)
    for (const language of ['es', 'en', 'zh-CN', 'ru', 'hi', 'ar']) {
      expect(Object.keys(catalog[language]!).filter((k) => k.startsWith('map.')).sort()).toEqual(keys)
      expect(catalog[language]!['map.notice']).toContain('{name}')
    }
  })
})

describe('sdk and owner screen', () => {
  it('reading, accepting and the rejection of a provider that no longer applies', async () => {
    const fake = setup()
    const client = fake.client()
    expect(await client.getMap(fake.appId)).toMatchObject({ provider: 'openfreemap', accepted: false, off: false, style_url: FREE })
    expect(await client.acceptMap(fake.appId, 'tiles.openfreemap.org')).toMatchObject({ accepted: true })
    const refused = await client.acceptMap(fake.appId, 'api.maptiler.com').catch((e: unknown) => e as EngineError)
    expect(refused).toMatchObject({ status: 409, details: [{ rule: 'map_provider_changed' }] })
    fake.map.off = true
    expect(await client.getMap(fake.appId)).toMatchObject({ style_url: null, off: true })
    expect(await client.openPanel(fake.appId, 'map')).toBe(true)
    expect(fake.panels).toEqual([{ panel: 'map', args: {} }])
  })
})
