import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import type { LicenseStatus } from '../../../sdk'
import es from '../i18n/messages.es.json'
import { LICENSE_RULES, OFFER_RULES, licenseBlock, licenseWhyKey, offerFor, payAddress, seatAddress, visibleProblems } from './license'

const notice = (which: string) => document.querySelector(`[data-license="${which}"]`) as HTMLElement | null
const found = async (which: string) => {
  await waitFor(() => expect(notice(which)).not.toBeNull())
  return notice(which)!
}
const long = (iso: string, language = 'en') => new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso))
const license = (partial: Partial<LicenseStatus>): LicenseStatus => {
  const fake = new FakeEngine()
  fake.setLicense(partial)
  return fake.license!
}
const at = '2040-01-01T00:00:00Z'

describe('license · what the state says', () => {
  it('why writing is not possible: not activated, expired or without a seat; nothing in a free app nor in grace with a seat', () => {
    expect(licenseBlock(null)).toBeNull()
    expect(licenseBlock(undefined)).toBeNull()
    expect(licenseBlock(license({}))).toBeNull()
    expect(licenseBlock(license({ state: 'grace' }))).toBeNull()
    expect(licenseBlock(license({ state: 'expired' }))).toBe('expired')
    expect(licenseBlock(license({ state: 'not_activated', own_seat: 'not_applicable' }))).toBe('not_activated')
    expect(licenseBlock(license({ own_seat: 'without' }))).toBe('no_seat')
  })

  it('the cause: offline takes precedence over the reason; a reason the page does not know is "unpaid"', () => {
    expect(licenseWhyKey(license({ cause: 'offline', reason: 'payment_failed' }))).toBe('license.why.offline')
    expect(licenseWhyKey(license({ reason: 'trial' }))).toBe('license.why.trial')
    expect(licenseWhyKey(license({ reason: 'paid' }))).toBe('license.why.unpaid')
    expect(licenseWhyKey(license({ reason: 'something_new' as never }))).toBe('license.why.unpaid')
  })

  it('only an https address is opened', () => {
    expect(payAddress(license({}))).toBe('https://pay.example.com/b/1')
    for (const bad of ['javascript:alert(1)', 'http://pay.example.com', 'nonsense', null]) expect(payAddress(license({ pay_url: bad }))).toBeNull()
  })

  it('the unregistered version only to the owner; the server that does not answer, only if the license is no longer valid', () => {
    const rules = ['license_unregistered_version', 'service_unreachable', 'license_server_no_key', 'license_altered']
    const problems = rules.map((rule) => ({ rule, message: rule, at }))
    const seen = (state: LicenseStatus['state'], owner: boolean) => visibleProblems(license({ state, problems }), owner).map((p) => p.rule)
    expect(seen('active', false)).toEqual(['license_altered'])
    expect(seen('active', true)).toEqual(['license_unregistered_version', 'license_altered'])
    expect(seen('grace', false)).toEqual(['service_unreachable', 'license_server_no_key', 'license_altered'])
  })

  it('every license rule the page can receive has its text and exists in the contract', () => {
    const contract = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../sdk/openapi.yaml'), 'utf8')
    for (const rule of LICENSE_RULES) {
      expect(es).toHaveProperty([`license.rule.${rule}`])
      expect(contract).toContain(rule)
    }
  })
})

describe('license · a free app does not change', () => {
  it('without a license in the state there is no notice, nobody is asked who they are and the denied action is explained as always', async () => {
    const fake = new FakeEngine()
    fake.deny('action:app.notes.create')
    renderApp(fake)
    await screen.findByText('0 records')
    expect(document.querySelector('[data-license]')).toBeNull()
    expect(document.querySelector('[data-license-block]')).toBeNull()
    expect(document.querySelector('.notices:not(.notices-ai)')).toBeNull()
    expect(fake.requests.some((r) => r.path.endsWith('/me') || r.path.endsWith('/license'))).toBe(false)
  })

  it('with a valid license and a seat there are no notices either', async () => {
    const fake = new FakeEngine()
    fake.setLicense({})
    renderApp(fake)
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
    expect(document.querySelector('[data-license]')).toBeNull()
  })
})

describe('license · notices', () => {
  it('in grace it says why, the date on which it blocks and where to pay; everything else stays the same', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ state: 'grace', reason: 'payment_failed' })
    renderApp(fake)
    const banner = await found('grace')
    expect(banner).toHaveAttribute('role', 'status')
    expect(banner).toHaveTextContent('The last payment of the license did not go through.')
    expect(banner).toHaveTextContent(long('2040-02-07T12:00:00Z'))
    expect(banner).toHaveTextContent('https://pay.example.com/b/1')
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument()
    expect(document.querySelector('[data-license-block]')).toBeNull()
  })

  it('it goes up and down by itself when the engine signals: grace, expired and back, without reloading', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ state: 'grace' })
    renderApp(fake)
    await found('grace')
    act(() => {
      fake.deny('action:app.notes.create', { rule: 'license_read_only' })
      fake.setLicense({ state: 'expired' })
    })
    const banner = await found('expired')
    expect(banner).toHaveAttribute('role', 'alert')
    expect(banner).toHaveTextContent(long('2040-02-07T12:00:00Z'))
    expect(notice('grace')).toBeNull()
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
    expect(document.querySelector('[data-license-block="expired"]')).toHaveTextContent('because the license expired')
    act(() => {
      fake.allow('action:app.notes.create')
      fake.setLicense({})
    })
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument()
    expect(document.querySelector('[data-license]')).toBeNull()
    expect(document.querySelector('[data-license-block]')).toBeNull()
  })

  it('expired: the expired allowed one (which the engine does not deny) is still offered', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Buy milk', status: 'open' })
    for (const a of ['create', 'delete']) fake.deny(`action:app.notes.${a}`, { rule: 'license_read_only' })
    fake.setLicense({ state: 'expired' })
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: 'Buy milk' }))
    const form = await screen.findByRole('form', { name: /Notes · #1/ })
    expect(within(form).getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('offline it does not send to pay: it says how it is renewed', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ state: 'grace', cause: 'offline' })
    renderApp(fake)
    const banner = await found('grace')
    expect(banner).toHaveTextContent('has not reached the license server')
    expect(banner).toHaveTextContent('the license renews by itself')
    expect(banner).not.toHaveTextContent('pay.example.com')
  })

  it('not activated: the owner opens the engine people screen; a guest does not get the button', async () => {
    const fake = new FakeEngine()
    const nothing = { plan: null, reason: null, pay_url: null, paid_until: null, refresh_by: null, grace_days: null, ends_at: null, blocks_at: null, cause: null, seats: null, taken: null, business_name: null }
    fake.setLicense({ ...nothing, state: 'not_activated', own_seat: 'not_applicable' })
    const user = userEvent.setup()
    renderApp(fake)
    const banner = await found('not_activated')
    await user.click(await within(banner).findByRole('button', { name: 'Open people and license' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'people', args: {} }]))
    expect(banner).toHaveTextContent('not activated yet')
    expect(notice('no_seat')).toBeNull()
  })

  it('without a seat: it tells a guest, without a button, and tells them whom to ask; when the seat is given it goes away', async () => {
    const fake = new FakeEngine()
    fake.me = { ...fake.me, door: 'network', group: 'reception' }
    fake.setLicense({ own_seat: 'without' })
    renderApp(fake, { language: 'es' })
    const banner = await found('no_seat')
    expect(banner).toHaveTextContent('No tienes lugar en esta licencia')
    expect(banner).toHaveTextContent('Pide un lugar a quien administra la app.')
    expect(within(banner).queryByRole('button')).toBeNull()
    act(() => fake.setLicense({}))
    await waitFor(() => expect(notice('no_seat')).toBeNull())
  })

  it('what does not add up is said with its rule; the unregistered version only to the owner and the clock to anyone', async () => {
    const fake = new FakeEngine()
    const problems = ['license_clock_wrong', 'license_other_business', 'license_unregistered_version', 'license_from_the_future'].map((rule) => ({ rule, message: `engine says ${rule}`, at }))
    fake.setLicense({ problems })
    renderApp(fake)
    const banner = await found('problems')
    await waitFor(() => expect(banner).toHaveTextContent('does not know this version of the system'))
    expect(banner).toHaveTextContent('The clock of the machine')
    expect(banner).toHaveTextContent('for another business')
    // A new rule, which the template does not know, is shown with the engine's message.
    expect(banner).toHaveTextContent('engine says license_from_the_future')
    act(() => {
      fake.me = { ...fake.me, group: 'reception' }
      fake.setLicense({ problems })
    })
    await waitFor(() => expect(notice('problems')).not.toHaveTextContent('does not know this version'))
    expect(notice('problems')).toHaveTextContent('The clock of the machine')
  })
})

describe('license · where to pay and rejections', () => {
  it('opens the payment page outside; if the window does not allow it, it copies the address and says so', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ state: 'expired' })
    const user = userEvent.setup()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    try {
      renderApp(fake)
      await user.click(within(await found('expired')).getByRole('button', { name: 'Open the payment page' }))
      expect(open).toHaveBeenCalledWith('https://pay.example.com/b/1', '_blank')
      expect(await screen.findByText(/Address copied/)).toBeInTheDocument()
      expect(await navigator.clipboard.readText()).toBe('https://pay.example.com/b/1')
      const other = { opener: window }
      open.mockReturnValue(other as never)
      await user.click(within(notice('expired')!).getByRole('button', { name: 'Open the payment page' }))
      expect(other.opener).toBeNull()
    } finally {
      open.mockRestore()
    }
  })

  it("an outdated page receives the license 403 and says so in the person's language, without blaming the permissions", async () => {
    const fake = new FakeEngine()
    fake.setLicense({})
    const user = userEvent.setup()
    renderApp(fake, { language: 'ru' })
    await user.click(await screen.findByRole('button', { name: 'Создать' }))
    const form = await screen.findByRole('form')
    await user.type(within(form).getByLabelText(/Title/), 'x')
    fake.deny('action:app.notes.create', { notify: false, rule: 'license_read_only' })
    await user.click(form.querySelector('button[type=submit]')!)
    const alert = await within(form).findByRole('alert')
    expect(alert).toHaveTextContent('Лицензия не действует')
    expect(within(alert).getByText('license_read_only')).toBeInTheDocument()
    expect(alert).not.toHaveTextContent('не дал такого разрешения')
  })
})

const offerOf = (state: 'offered' | 'ready' | 'failed', extra: { rule?: string; message?: string } = {}) => ({
  version: '1.2.0',
  state,
  rule: state === 'failed' ? (extra.rule ?? 'offer_unreachable') : null,
  message: state === 'failed' ? (extra.message ?? 'engine says it failed') : null,
  at,
})

describe('license · a new version of the system', () => {
  it('the address to stop paying is only valid if it is https; the offer notice is only for whoever administers', () => {
    expect(seatAddress(license({ seat_url: 'https://billing.example.com/stop' }))).toBe('https://billing.example.com/stop')
    for (const bad of ['http://billing.example.com', 'javascript:alert(1)', 'nonsense', null, undefined]) expect(seatAddress(license({ seat_url: bad }))).toBeNull()
    const withOffer = license({ offer: offerOf('ready') })
    expect(offerFor(withOffer, true)).not.toBeNull()
    expect(offerFor(withOffer, false)).toBeNull()
    expect(offerFor(license({ offer: null }), true)).toBeNull()
    expect(offerFor(license({ offer: offerOf('ready'), system_version: '1.2.0' }), true), 'ya la corre').toBeNull()
  })

  it('every rule of a failed offer has its text in the six languages and exists in the contract', () => {
    const contract = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../sdk/openapi.yaml'), 'utf8')
    for (const rule of OFFER_RULES) {
      expect(es).toHaveProperty([`license.offer.rule.${rule}`])
      expect(contract).toContain(rule)
    }
  })

  it('ready: the owner reads it with the people button; an administrator, that only the owner applies it, without a button', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ offer: offerOf('ready') })
    const user = userEvent.setup()
    renderApp(fake)
    const banner = await found('offer')
    await waitFor(() => expect(banner).toHaveTextContent('Version 1.2.0 is ready. Apply it from the engine'))
    await user.click(within(banner).getByRole('button', { name: 'Open people and license' }))
    await waitFor(() => expect(fake.panels).toEqual([{ panel: 'people', args: {} }]))
    act(() => {
      fake.me = { ...fake.me, group: 'admins' }
      fake.setLicense({ offer: offerOf('ready') })
    })
    await waitFor(() => expect(notice('offer')).toHaveTextContent('Only the owner can apply it'))
    expect(within(notice('offer')!).queryByRole('button')).toBeNull()
  })

  it('failed: it says why with the rule text; an unknown rule, with the engine message', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ offer: offerOf('failed', { rule: 'offer_too_large' }) })
    renderApp(fake)
    expect(await found('offer')).toHaveTextContent('Version 1.2.0 could not be brought. The file is larger than allowed.')
    act(() => fake.setLicense({ offer: offerOf('failed', { rule: 'system_photo_invalid', message: 'photo is broken' }) }))
    await waitFor(() => expect(notice('offer')).toHaveTextContent('photo is broken'))
  })

  it('offered, absent or for someone who does not administer: no notice', async () => {
    const fake = new FakeEngine()
    fake.setLicense({ offer: offerOf('offered') })
    renderApp(fake)
    await screen.findByText('0 records')
    await waitFor(() => expect(fake.requests.some((r) => r.path.endsWith('/me'))).toBe(true))
    expect(notice('offer')).toBeNull()
    act(() => fake.setLicense({ offer: offerOf('ready') }))
    await found('offer')
    act(() => {
      fake.me = { ...fake.me, door: 'network', group: 'reception' }
      fake.setLicense({ offer: offerOf('ready') })
    })
    await waitFor(() => expect(notice('offer')).toBeNull())
    act(() => {
      fake.me = { ...fake.me, group: 'owner' }
      fake.setLicense({ offer: null })
    })
    await waitFor(() => expect(notice('offer')).toBeNull())
  })
})

describe('license · the seat already included in the VillApps account', () => {
  const seatUrl = 'https://billing.example.com/stop'

  it('with a seat and an address it says so and gives the address; when closed it is remembered while the page stays open and for that app', async () => {
        const fake = new FakeEngine()
    fake.setLicense({ seat_url: seatUrl })
    const user = userEvent.setup()
    const view = renderApp(fake)
    const banner = await found('seat_url')
    expect(banner).toHaveTextContent('Your seat in this system already includes your VillApps account')
    expect(banner).toHaveTextContent(seatUrl)
    await user.click(within(banner).getByRole('button', { name: 'Dismiss' }))
    expect(notice('seat_url')).toBeNull()
    view.unmount()
    renderApp(fake)
    await screen.findByText('0 records')
    expect(notice('seat_url')).toBeNull()
    // Another address is notified again.
    act(() => fake.setLicense({ seat_url: 'https://billing.example.com/other' }))
    await found('seat_url')
      })

  it('without an address, without a seat or with an address that is not https, it is never mentioned', async () => {
        const fake = new FakeEngine()
    fake.setLicense({ seat_url: null })
    renderApp(fake)
    await screen.findByText('0 records')
    for (const partial of [{ seat_url: seatUrl, own_seat: 'without' as const }, { seat_url: 'http://billing.example.com/stop' }, { seat_url: undefined }]) {
      act(() => fake.setLicense(partial))
      await waitFor(() => expect(fake.license).toMatchObject(partial))
      expect(notice('seat_url')).toBeNull()
    }
    expect(document.body).not.toHaveTextContent('already includes your VillApps account')
  })
})
