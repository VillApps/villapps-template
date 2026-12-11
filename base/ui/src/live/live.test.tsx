import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineError, type LiveRequest } from '../../../sdk'
import type { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { engineWith } from '../../../testing/screens'
import { ARRIVAL_TIMEOUT_MS } from '../ai-person/bridge'
import { useLivePoll } from './useLivePoll'

const name = { name: 'name', type: 'text', required: true }
const FIELDS = [
  name,
  { name: 'tag', type: 'code', label: 'Tag' },
  { name: 'place', type: 'location', label: 'Place' },
  { name: 'photos', type: 'photo', label: 'Photos' },
  { name: 'tilt', type: 'reading', measure: 'inclination', label: 'Tilt' },
  { name: 'room', type: 'scan', mode: 'space', label: 'Room' },
]

let focused = true
beforeEach(() => {
  focused = true
  vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
})
afterEach(() => {
  vi.restoreAllMocks()
})

async function open(options: { language?: string; before?: (fake: FakeEngine) => void } = {}) {
  const fake = engineWith({ name: 'visits', title: 'Visits', fields: FIELDS, columns: ['name'] }, { name: 'lines', title: 'Lines', fields: [name], columns: ['name'] })
  fake.capabilities.push('live-capture')
  fake.live.pollMs = 1_000
  fake.insert('visits', { name: 'First', tag: 'A1' })
  options.before?.(fake)
  const view = renderApp(fake, { language: options.language ?? 'en' })
  await screen.findByRole('table')
  return { fake, view, user: userEvent.setup() }
}
const code = (fake: FakeEngine, partial: Partial<LiveRequest> = {}) => fake.live.ask({ screen: 'app.visits', field: 'tag', kind: 'code', ...partial })
const card = (id: string) => document.querySelector<HTMLElement>(`[data-live="${id}"]`)
const findCard = (id: string) => waitFor(() => { expect(card(id)).not.toBeNull(); return card(id)! }, { timeout: 4000 })
const form = () => document.querySelector<HTMLFormElement>('form.record-form')
const field = (n: string) => document.querySelector<HTMLElement>(`form.record-form [data-field="${n}"]`)!
const control = (n: string) => field(n)?.querySelector<HTMLInputElement>('input') as HTMLInputElement
const actions = (fake: FakeEngine) => fake.live.log.map(([what]) => what)
const saves = (fake: FakeEngine) => fake.requests.filter((r) => /\/records/.test(r.path) && r.method !== 'GET')
const headerOf = (r: { headers: Headers }) => r.headers.get('VillApps-Live-Request')
const accept = async (user: ReturnType<typeof userEvent.setup>, id: string) => {
  await user.click(within(await findCard(id)).getByRole('button', { name: 'Accept' }))
  await waitFor(() => expect(form()?.querySelector('[data-live]')).not.toBeNull())
  await waitFor(() => expect(control('tag')).toBeTruthy(), { timeout: 4000 })
}
const polled = async (fake: FakeEngine) => {
  const before = fake.live.polls.length
  await waitFor(() => expect(fake.live.polls.length).toBeGreaterThan(before), { timeout: 4000 })
}

describe('the live capture card', () => {
  it('says who asks, what, where and of which record, without any value', async () => {
    const { fake } = await open()
    const fresh = code(fake)
    const edit = code(fake, { field: 'photos', kind: 'photo', record: 1, client: null, to: 'person:102' })
    expect(await findCard(fresh.id)).toHaveTextContent('You, with my-ai · Asks for a code In “Tag” of Visits New record')
    expect(card(edit.id)).toHaveTextContent('The owner of the app, with their AI · Asks for a photo In “Photos” of Visits Record #1')
    expect(screen.getByRole('status', { name: 'Live capture requests' })).not.toHaveTextContent('First')
  })

  it('without the capability it does not ask; with a denied one it stays silent until what was granted changes', async () => {
    const { fake, view } = await open({ before: (f) => f.capabilities.splice(f.capabilities.indexOf('live-capture'), 1) })
    code(fake)
    await act(async () => void window.dispatchEvent(new Event('focus')))
    expect(fake.live.polls).toEqual([])
    view.unmount()

    const denied = await open({ before: (f) => { f.live.listFailure = { status: 403, code: 'audience_denied' } } })
    await waitFor(() => expect(denied.fake.live.polls).toHaveLength(1))
    const asked = code(denied.fake)
    denied.fake.live.listFailure = null
    await act(async () => void window.dispatchEvent(new Event('focus')))
    expect(denied.fake.live.polls).toHaveLength(1)
    denied.fake.notify({ tables: [], atoms_changed: true })
    await findCard(asked.id)
  })

  it('a reading and a scan are shown as phone ones and can only be denied', async () => {
    const { fake, user } = await open()
    const reading = code(fake, { field: 'tilt', kind: 'reading' })
    const scan = code(fake, { field: 'room', kind: 'scan' })
    for (const id of [reading.id, scan.id]) {
      expect(await findCard(id)).toHaveTextContent('Only from a phone')
      expect(within(card(id)!).queryByRole('button', { name: 'Accept' })).toBeNull()
    }
    await user.click(within(card(scan.id)!).getByRole('button', { name: 'Decline' }))
    await waitFor(() => expect(card(scan.id)).toBeNull())
    expect(fake.live.get(scan.id).state).toBe('declined')
    expect(card(reading.id)).not.toBeNull()
  })

  it('what this page cannot do it says so: without permission, without a license or a screen without a card', async () => {
    const { fake } = await open({ before: (f) => {
      f.entry('app.visits').denied = ['action:app.visits.create', 'field:app.visits.place'] as never
    } })
    const create = code(fake)
    const hidden = code(fake, { field: 'place', kind: 'location', record: 1 })
    const gone = code(fake, { screen: 'app.nope' })
    expect(await findCard(create.id)).toHaveTextContent('You do not have permission')
    expect(card(hidden.id)).toHaveTextContent('You do not have permission')
    expect(card(gone.id)).toHaveTextContent('This page cannot fill it in')
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
    act(() => fake.setLicense({ state: 'expired' }))
    await waitFor(() => expect(card(create.id)).toHaveTextContent('the license expired'))
  })

  it('in the six languages', async () => {
    for (const [language, title] of [['es', 'Peticiones de captura en vivo'], ['ru', 'Запросы живого ввода'], ['hi', 'लाइव एंट्री के अनुरोध'], ['ar', 'طلبات الإدخال المباشر'], ['zh-CN', '实时录入请求']] as const) {
      const { fake, view } = await open({ language })
      const asked = code(fake)
      expect(within(screen.getByRole('main')).queryByRole('status', { name: title }) ?? (await screen.findByRole('status', { name: title }, { timeout: 4000 }))).toBeInTheDocument()
      expect(card(asked.id)!.textContent).not.toMatch(/live\./)
      view.unmount()
    }
  })
})

describe('attending', () => {
  it('takes, opens a new record with the field marked and focused, and the save counts it as done', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await accept(user, asked.id)
    expect(actions(fake)).toEqual(['take'])
    expect(screen.getByRole('form', { name: /New: Visits/ })).toBeInTheDocument()
    expect(field('tag')).toHaveClass('live-asked')
    expect(field('tag').querySelector('[data-live-mark="code"]')).toHaveTextContent('Asked for: a code')
    expect(control('tag')).toHaveAccessibleDescription(/Asked for: a code/)
    await waitFor(() => expect(control('tag')).toHaveFocus())
    // What was taken is no longer in the card: it is in its form.
    expect(document.querySelector('.live-requests')).toBeNull()
    await user.keyboard('B77')
    await user.type(control('name'), 'Second')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('done'))
    expect(headerOf(saves(fake)[0]!)).toBe(`${asked.id};holder=${fake.live.polls[0]}`)
    expect(fake.tables.visits!.find((r) => r.name === 'Second')).toMatchObject({ tag: 'B77', id: fake.live.get(asked.id).result_record })
    await waitFor(() => expect(form()).toBeNull())
    expect(await screen.findByText(/#2/, { selector: '.banner-ok' })).not.toHaveTextContent('no longer open')
    await polled(fake)
    expect(actions(fake)).toEqual(['take', 'done'])
  })

  it('on an existing record, from another screen: it leads there and changes that one', async () => {
    const { fake, user } = await open()
    const asked = code(fake, { record: 1 })
    await user.click(screen.getByRole('link', { name: 'Lines' }))
    await screen.findByRole('heading', { level: 1, name: 'Lines' })
    await accept(user, asked.id)
    expect(control('name')).toHaveValue('First')
    await user.clear(control('tag'))
    await user.type(control('tag'), 'C9')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.live.get(asked.id)).toMatchObject({ state: 'done', result_record: 1 }))
    expect(fake.tables.visits![0]).toMatchObject({ tag: 'C9' })
  })

  it('capturing the same value counts; saving without capturing it sends nothing and says so in its field', async () => {
    const { fake, user } = await open()
    const asked = code(fake, { record: 1 })
    await accept(user, asked.id)
    await user.type(control('name'), '!')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await within(field('tag')).findByRole('alert')).toHaveTextContent('Capture what was asked for before saving')
    expect(saves(fake)).toEqual([])
    await user.clear(control('tag'))
    await user.type(control('tag'), 'A1')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('done'))
    expect(saves(fake)[0]!.body).toMatchObject({ values: { name: 'First!', tag: 'A1' } })
  })

  it('a chosen photo is uploaded and goes in the same save; the focus stays on taking it', async () => {
    const { fake, user } = await open()
    const asked = code(fake, { field: 'photos', kind: 'photo' })
    await user.click(within(await findCard(asked.id)).getByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(within(field('photos')).getByRole('button', { name: 'Take photo' })).toHaveFocus())
    await user.upload(field('photos').querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array(64).map((_, i) => [0xff, 0xd8, 0xff][i] ?? 1)], 'a.jpg', { type: 'image/jpeg' }))
    await user.type(control('name'), 'With photo')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('done'))
    expect(fake.tables.visits!.find((r) => r.name === 'With photo')!.photos).toHaveLength(1)
  })

  it('the first one wins: if another device already took it, it says so and nothing opens', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await findCard(asked.id)
    fake.live.takeElsewhere(asked.id)
    await user.click(within(card(asked.id)!).getByRole('button', { name: 'Accept' }))
    expect(await screen.findByText(/Another of your devices already took it/)).toBeInTheDocument()
    expect(form()).toBeNull()
    await waitFor(() => expect(card(asked.id)).toBeNull(), { timeout: 4000 })
    await user.click(screen.getByRole('button', { name: 'Got it' }))
    expect(document.querySelector('.live-requests')).toBeNull()
  })

  it('with a form open it does not take it and what was typed stays', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await findCard(asked.id)
    await user.click(screen.getByRole('button', { name: 'New' }))
    await user.type(await waitFor(() => { expect(control('name')).toBeTruthy(); return control('name') }), 'Mine')
    await user.click(within(card(asked.id)!).getByRole('button', { name: 'Accept' }))
    expect(await screen.findByText(/Finish or close the open form/)).toBeInTheDocument()
    expect(actions(fake)).toEqual([])
    expect(control('name')).toHaveValue('Mine')
  })

  it('denying it in the form finishes it and lets the rest be saved as the person\'s', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await accept(user, asked.id)
    await user.type(control('name'), 'Kept')
    await user.click(within(form()!.querySelector<HTMLElement>('[data-live]')!).getByRole('button', { name: 'Decline' }))
    await waitFor(() => expect(form()!.querySelector('[data-live]')).toBeNull())
    // The button is gone: the focus stays on the field that was requested.
    expect(control('tag')).toHaveFocus()
    expect(control('name')).toHaveValue('Kept')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.visits!.some((r) => r.name === 'Kept')).toBe(true))
    expect(headerOf(saves(fake)[0]!)).toBeNull()
    expect(fake.live.get(asked.id).state).toBe('declined')
  })
})

describe('releasing it', () => {
  it('cancelling, going to another screen, opening something else or closing the page give it back', async () => {
    const { fake, user, view } = await open()
    const asked = code(fake)
    const released = (n: number) => waitFor(() => expect(actions(fake).filter((a) => a === 'release')).toHaveLength(n))
    await accept(user, asked.id)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await released(1)
    await accept(user, asked.id)
    await user.click(screen.getByRole('link', { name: 'Lines' }))
    await released(2)
    await accept(user, asked.id)
    await user.click(screen.getByRole('button', { name: 'New' }))
    await released(3)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await accept(user, asked.id)
    await act(async () => void window.dispatchEvent(new Event('pagehide')))
    await released(4)
    view.unmount()
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('pending'))
  })

  it('"New" or the same record of the list open a clean form, without what was captured for the request', async () => {
    const { fake, user } = await open()
    const fresh = code(fake)
    await accept(user, fresh.id)
    await user.type(control('tag'), 'B2')
    await user.click(screen.getByRole('button', { name: 'New' }))
    await waitFor(() => expect(fake.live.get(fresh.id).state).toBe('pending'))
    await waitFor(() => expect(control('tag')).toHaveValue(''))
    expect(await findCard(fresh.id)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    const edit = code(fake, { record: 1 })
    await accept(user, edit.id)
    await user.type(control('tag'), 'Z')
    await user.click(within(screen.getByRole('table')).getByText('First'))
    await waitFor(() => expect(fake.live.get(edit.id).state).toBe('pending'))
    await waitFor(() => expect(control('tag')).toHaveValue('A1'))
    expect(form()!.querySelector('[data-live]')).toBeNull()
  })

  it('if the page returns after releasing it on leaving, it stays marked: it takes it again, or says it was lost', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await accept(user, asked.id)
    await user.type(control('tag'), 'B2')
    const leaveAndReturn = async (meanwhile = () => {}) => {
      const before = actions(fake).filter((a) => a === 'release').length
      await act(async () => void window.dispatchEvent(new Event('pagehide')))
      expect(form()!.querySelector('[data-live]')).not.toBeNull()
      await waitFor(() => expect(actions(fake).filter((a) => a === 'release').length).toBe(before + 1))
      meanwhile()
      await act(async () => void window.dispatchEvent(new Event('pageshow')))
    }
    await leaveAndReturn()
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('taken'), { timeout: 4000 })
    expect(control('tag')).toHaveValue('B2')
    await leaveAndReturn(() => fake.live.takeElsewhere(asked.id))
    expect(await screen.findByText(/no longer open here/, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(control('tag')).toHaveValue('B2')
  })

  it('if the record takes longer than expected, it is released, it says so and its form does not open', async () => {
    let answer!: () => void
    let slow = false
    const { fake, user } = await open({ before: (f) => {
      const real = f.fetch
      Object.assign(f, { fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
        if (slow && String(i).endsWith('/records/1')) await new Promise<void>((resolve) => { answer = resolve })
        return real(i, init)
      } })
    } })
    const asked = code(fake, { record: 1 })
    await findCard(asked.id)
    slow = true
    const set = globalThis.setTimeout
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, ms?: number) => set(run, ms === ARRIVAL_TIMEOUT_MS ? 50 : ms)) as typeof setTimeout)
    await user.click(within(card(asked.id)!).getByRole('button', { name: 'Accept' }))
    expect(await screen.findByText(/could not be opened/)).toBeInTheDocument()
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('pending'))
    await act(async () => answer())
    await findCard(asked.id)
    expect(form()).toBeNull()
    expect(document.querySelector('aside.panel')).toBeNull()
  })

  it('what was taken is kept by asking even when the page is not in front; if it expires, it is taken again', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await accept(user, asked.id)
    focused = false
    await polled(fake)
    fake.live.lapse(asked.id)
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('taken'), { timeout: 4000 })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('pending'))
  })

  it('once lost, without the page in front it stops asking', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { fake, user } = await open()
      const asked = code(fake)
      await accept(user, asked.id)
      focused = false
      fake.live.end(asked.id, 'declined')
      await screen.findByText(/no longer open here/, {}, { timeout: 4000 })
      const before = fake.live.polls.length
      await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)))
      expect(fake.live.polls.length).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })

  it('if it could not be released, the next reading releases it and it is offered again', async () => {
    const { fake } = await open()
    await waitFor(() => expect(fake.live.polls.length).toBeGreaterThan(0))
    const asked = code(fake)
    fake.live.get(asked.id).state = 'taken'
    fake.live.takenBy.set(asked.id, fake.live.polls[0]!)
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('pending'), { timeout: 4000 })
    await findCard(asked.id)
  })

  it('a record that is gone or frozen finishes it with its reason', async () => {
    const { fake, user } = await open()
    const gone = code(fake, { record: 99 })
    await user.click(within(await findCard(gone.id)).getByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(fake.live.get(gone.id)).toMatchObject({ state: 'expired', reason: 'record_gone' }))
    expect(await screen.findByText(/Its record can no longer be changed/)).toBeInTheDocument()
    expect(form()).toBeNull()
  })

  it('a record that froze in the meantime too', async () => {
    const { fake, user } = await open({ before: (f) => {
      f.entry('app.visits').definition = { ...(f.entry('app.visits').definition as object), keeping: { freeze: { field: 'name', values: ['Closed'] } } } as never
    } })
    const asked = code(fake, { record: 1 })
    await accept(user, asked.id)
    fake.tables.visits![0]!.name = 'Closed'
    await user.clear(control('tag'))
    await user.type(control('tag'), 'Z')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.live.get(asked.id)).toMatchObject({ state: 'expired', reason: 'record_gone' }))
    expect(fake.tables.visits![0]).toMatchObject({ tag: 'A1' })
    expect(await screen.findByText(/Its record can no longer be changed/)).toBeInTheDocument()
    // What was captured was not saved: it stays in view, read-only, and it says so.
    await waitFor(() => expect(form()!.closest('.record-panel')!.querySelector('[data-frozen]')).not.toBeNull())
    expect(control('tag')).toHaveValue('Z')
    expect(control('tag')).toBeDisabled()
    expect(form()!.querySelector('.banner-error')).toHaveTextContent('What you captured was not saved')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(form()).toBeNull()
  })

  it('if the list gives it as finished because it froze, it does not promise to save and what was captured stays', async () => {
    const { fake, user } = await open({ before: (f) => {
      f.entry('app.visits').definition = { ...(f.entry('app.visits').definition as object), keeping: { freeze: { field: 'name', values: ['Closed'] } } } as never
    } })
    const asked = code(fake, { record: 1 })
    await accept(user, asked.id)
    await user.clear(control('tag'))
    await user.type(control('tag'), 'CAPTURED')
    fake.tables.visits![0]!.name = 'Closed'
    fake.live.end(asked.id, 'expired')
    await screen.findByText(/no longer open here/, {}, { timeout: 4000 })
    expect(form()!.querySelector('[data-live]')).toHaveTextContent('If it can still be saved')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText(/What you captured was not saved/)
    await waitFor(() => expect(form()!.closest('.record-panel')!.querySelector('[data-frozen]')).not.toBeNull())
    expect(control('tag')).toHaveValue('CAPTURED')
    expect(fake.tables.visits![0]).toMatchObject({ tag: 'A1' })
  })
})

describe('the request is gone when saving', () => {
  for (const rule of ['live_request_not_found', 'live_request_not_yours', 'live_request_final', 'live_field_missing', 'live_request_mismatch']) {
    it(`${rule}: it is saved just one more time, without it, and it says so`, async () => {
      const { fake, user } = await open()
      const asked = code(fake)
      await accept(user, asked.id)
      await user.type(control('tag'), 'B2')
      await user.type(control('name'), 'Kept')
      fake.live.refuseSave = rule
      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(await screen.findByText(/The live capture request was no longer open; what you captured was saved/)).toBeInTheDocument()
      expect(saves(fake).map((r) => headerOf(r) !== null)).toEqual([true, false])
      expect(fake.tables.visits!.filter((r) => r.name === 'Kept')).toMatchObject([{ tag: 'B2' }])
      // It is the same creation: the same key, so that it is not saved twice.
      expect(new Set(saves(fake).map((r) => r.headers.get('Idempotency-Key'))).size).toBe(1)
    })
  }

  it('another rejection is not retried without it: the form stays and the request remains taken', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await accept(user, asked.id)
    await user.type(control('tag'), 'B2')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await within(field('name')).findByRole('alert')
    expect(saves(fake)).toHaveLength(1)
    expect(fake.live.get(asked.id).state).toBe('taken')
    await user.type(control('name'), 'Now')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.live.get(asked.id).state).toBe('done'))
  })

  it('if the response is lost, saving again does not create another record and the request counts as attended', async () => {
    const { fake, user } = await open({ before: (f) => {
      const real = f.fetch
      let lose = true
      Object.assign(f, { fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
        const answer = await real(i, init)
        if (lose && init?.method === 'POST' && String(i).endsWith('/records')) {
          lose = false
          throw new TypeError('network error')
        }
        return answer
      } })
    } })
    const asked = code(fake)
    await accept(user, asked.id)
    await user.type(control('tag'), 'B2')
    await user.type(control('name'), 'Once')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(form()!.querySelector('.banner-error')).not.toBeNull())
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(form()).toBeNull())
    expect(fake.tables.visits!.filter((r) => r.name === 'Once')).toHaveLength(1)
    expect(fake.live.get(asked.id).state).toBe('done')
    expect(screen.queryByText(/was no longer open/)).toBeNull()
  })

  it('if the response of the save without the request is lost, saving again also says so', async () => {
    let posts = 0
    const { fake, user } = await open({ before: (f) => {
      const real = f.fetch
      Object.assign(f, { fetch: async (i: RequestInfo | URL, init?: RequestInit) => {
        const answer = await real(i, init)
        if (init?.method === 'POST' && String(i).endsWith('/records') && ++posts === 2) throw new TypeError('network error')
        return answer
      } })
    } })
    const asked = code(fake)
    await accept(user, asked.id)
    await user.type(control('tag'), 'B2')
    await user.type(control('name'), 'Once')
    fake.live.refuseSave = 'live_request_final'
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(form()!.querySelector('.banner-error')).not.toBeNull())
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/The live capture request was no longer open; what you captured was saved/)).toBeInTheDocument()
    expect(fake.tables.visits!.filter((r) => r.name === 'Once')).toHaveLength(1)
  })

  it('if it ends elsewhere with the form open, it says so and saving is possible', async () => {
    const { fake, user } = await open()
    const asked = code(fake)
    await accept(user, asked.id)
    fake.live.end(asked.id, 'declined')
    expect(await screen.findByText(/no longer open here/, {}, { timeout: 4000 })).toBeInTheDocument()
    await user.type(control('name'), 'Mine')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.visits!.some((r) => r.name === 'Mine')).toBe(true))
  })
})

describe('how often it asks', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  it('every 4 s and only in front; when returning it asks right away; with something taken, even when not in front', async () => {
    const read = vi.fn(async () => 4_000)
    const { rerender } = renderHook(({ holding }) => useLivePoll(read, holding), { initialProps: { holding: false } })
    await tick(0)
    expect(read).toHaveBeenCalledTimes(1)
    await tick(3_999)
    expect(read).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(read).toHaveBeenCalledTimes(2)
    focused = false
    await tick(60_000)
    expect(read).toHaveBeenCalledTimes(2)
    focused = true
    fireEvent.focus(window)
    await tick(0)
    expect(read).toHaveBeenCalledTimes(3)
    focused = false
    rerender({ holding: true })
    await tick(8_000)
    expect(read).toHaveBeenCalledTimes(5)
  })

  it('entering and leaving the page does not pile up readings, and one that does not answer is given up as lost', async () => {
    let answer!: (ms: number) => void
    const read = vi.fn((signal: AbortSignal) => new Promise<number>((resolve, reject) => {
      answer = resolve
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
    renderHook(() => useLivePoll(read, false))
    await tick(0)
    for (let i = 0; i < 5; i += 1) fireEvent.focus(window)
    await tick(14_000)
    expect(read).toHaveBeenCalledTimes(1)
    // At 15 s it is released and, being a failure, it waits double.
    await tick(1_000)
    await tick(7_999)
    expect(read).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(read).toHaveBeenCalledTimes(2)
    answer(4_000)
    await tick(0)
    for (let i = 0; i < 5; i += 1) fireEvent.focus(window)
    await tick(999)
    expect(read).toHaveBeenCalledTimes(2)
    await tick(1)
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('a failure doubles the wait and with 403 or 404 it stops', async () => {
    const read = vi.fn(async (): Promise<number> => { throw new EngineError(503, 'unexpected_response', 'down') })
    const { unmount } = renderHook(() => useLivePoll(read, false))
    await tick(0)
    await tick(8_000)
    expect(read).toHaveBeenCalledTimes(2)
    await tick(15_999)
    expect(read).toHaveBeenCalledTimes(2)
    await tick(1)
    expect(read).toHaveBeenCalledTimes(3)
    unmount()
    await tick(120_000)
    expect(read).toHaveBeenCalledTimes(3)

    const denied = vi.fn(async (): Promise<number> => { throw new EngineError(404, 'not_found', 'no') })
    renderHook(() => useLivePoll(denied, false))
    await tick(0)
    fireEvent.focus(window)
    await tick(120_000)
    expect(denied).toHaveBeenCalledTimes(1)
  })
})
