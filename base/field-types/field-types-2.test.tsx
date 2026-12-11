import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FieldRule, ReadValue, WriteValue } from '../sdk'
import { FakeEngine } from '../testing/fake-engine'
import { atomEntry } from '../testing/fixtures'
import { EngineProvider, useEngine } from '../ui/src/engine/EngineContext'
import { currencyText, deviceText, readingText } from '../ui/src/fields/texts'
import { defaultCatalog, I18nProvider, makeValue } from '../ui/src/i18n/I18n'
import { FieldCell, FieldEditor } from '../ui/src/registry'

// The eight types that carry no file: their editor and their cell against the fake engine.

const SCREEN = 'app.gear'
const FIELDS: FieldRule[] = [
  { name: 'price', label: 'Price', type: 'currency' },
  { name: 'code', label: 'Code', type: 'code', formats: ['ean13', 'ean8'] },
  { name: 'link', label: 'Link', type: 'link' },
  { name: 'place', label: 'Place', type: 'location' },
  { name: 'tag', label: 'Tag', type: 'nfc' },
  { name: 'tilt', label: 'Tilt', type: 'reading', measure: 'inclination' },
  { name: 'temp', label: 'Temp', type: 'bluetooth', mode: 'listen', format: 'float32', unit: '°C' },
  { name: 'weight', label: 'Weight', type: 'serial', mode: 'read', format: 'number', unit: 'kg' },
  { name: 'raw', label: 'Raw', type: 'serial', mode: 'read', format: 'text' },
]
const by = (name: string) => FIELDS.find((f) => f.name === name)!

function engine(currency?: object) {
  const fake = new FakeEngine()
  fake.atoms.push(atomEntry({ kind: 'screen', id: SCREEN, ref: 'screen:app.gear', definition: { kind: 'screen', id: SCREEN, title: 'Gear', table: 'gear', fields: FIELDS } as never }))
  if (currency) fake.setDefinition(fake.appId, { ...(fake.entry(fake.appId).definition as object), currency })
  return fake
}

function Ready({ children }: { children: React.ReactNode }) {
  return useEngine().info ? <>{children}</> : null
}

/** The editor with its live value, inside a form, as in the capture. */
async function edit(name: string, initial?: WriteValue, fake = engine(), options: { disabled?: boolean; language?: string } = {}) {
  const seen: Array<WriteValue | undefined> = []
  const submit = vi.fn((e: React.FormEvent) => e.preventDefault())
  function Harness() {
    const [value, setValue] = useState<WriteValue | undefined>(initial)
    return (
      <form onSubmit={submit}>
        <FieldEditor
          field={by(name)}
          screenId={SCREEN}
          value={value}
          inputId="x"
          disabled={options.disabled}
          onChange={(v) => {
            seen.push(v)
            setValue(v)
          }}
        />
        <button type="submit">Save</button>
      </form>
    )
  }
  const view = render(
    <EngineProvider client={fake.client()} appId={fake.appId}>
      <I18nProvider language={options.language ?? 'en'} appLanguage="en">
        <Ready>
          <Harness />
        </Ready>
      </I18nProvider>
    </EngineProvider>,
  )
  const input = await waitFor(() => {
    const el = view.container.querySelector('#x')
    if (!el) throw new Error('sin editor')
    return el as HTMLInputElement
  })
  return { fake, seen, submit, input, user: userEvent.setup(), last: () => seen.at(-1), ...view }
}

function cell(name: string, value: ReadValue, fake = engine(), language = 'en') {
  return render(
    <EngineProvider client={fake.client()} appId={fake.appId}>
      <I18nProvider language={language} appLanguage="en">
        <Ready>
          <FieldCell field={by(name)} value={value} record={{ id: 1 } as never} />
        </Ready>
      </I18nProvider>
    </EngineProvider>,
  )
}

const t = (language: string) => makeValue(defaultCatalog, language, 'en').t

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation')
})
function geolocation(get: Geolocation['getCurrentPosition']) {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } })
}

describe('currency', () => {
  it('the amount is written as exact text and with the app currency, in the language of whoever is looking', async () => {
    const { input, user, last, container } = await edit('price', undefined, engine({ code: 'EUR' }))
    await user.type(input, '١٢.5')
    expect(last()).toBe('12.5')
    await waitFor(() => expect(container.querySelector('.currency-symbol')).toHaveTextContent('€'))

    expect(currencyText('1234567890123.45', undefined, 'es')).toBe('$1,234,567,890,123.45')
    expect(currencyText('12345678901234567.89', { code: 'USD' }, 'en')).toBe('$12,345,678,901,234,567.89')
    expect(currencyText('-1234.5', { code: 'MXN' }, 'en')).toBe('-$1,234.50')
    expect(currencyText('-0.4', { code: 'JPY', decimals: 0 }, 'en')).toBe('¥0')
    expect(currencyText('10.50', { decimals: 0 }, 'en')).toBe('$11')
    expect(currencyText('x', undefined, 'en')).toBe('x')
    expect(currencyText('1234.5', { code: 'RUB' }, 'ru').replace(/\s/g, ' ')).toBe('1 234,50 ₽')
    expect(currencyText('1234.5', { code: 'USD' }, 'ar')).toMatch(/1,234\.50/)
    expect(currencyText('1234.5', { code: 'INR' }, 'hi')).toBe('₹1,234.50')
  })

  it('the cell uses the app currency', async () => {
    cell('price', '1234.50', engine({ code: 'GBP', decimals: 0 }))
    expect(await screen.findByText('£1,235')).toBeInTheDocument()
  })
})

describe('code', () => {
  it('a connected reader types and ends with Enter: the form is not saved and the field is left', async () => {
    const { input, user, submit, last } = await edit('code')
    await user.type(input, '7501031311309{Enter}')
    expect(last()).toBe('7501031311309')
    expect(submit).not.toHaveBeenCalled()
    expect(input).not.toHaveFocus()
    expect(await screen.findByText('Valid EAN-13 code')).toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).toHaveAttribute('dir', 'ltr')
  })

  it('the check digit and the format are reported on leaving, not while typing', async () => {
    const { input, user } = await edit('code')
    await user.type(input, '7501031311308')
    expect(screen.queryByText(/check digit/)).toBeNull()
    await user.tab()
    expect(await screen.findByText('Fails the EAN-13 check digit: scan it again or review the entry.')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    await user.clear(input)
    await user.type(input, '12')
    await user.tab()
    expect(await screen.findByText('Does not have the form of EAN-13, EAN-8.')).toBeInTheDocument()
  })

  it('the Enter that confirms a composition does not leave the field', async () => {
    const { input } = await edit('code', '1')
    input.focus()
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
    expect(input).toHaveFocus()
  })
})

describe('a field-type atom over these types', () => {
  it('the field takes its own keys from the atom (formats, mode, unit…)', async () => {
    const fake = engine()
    fake.atoms.push(atomEntry({ kind: 'field-type', id: 'app.ean', ref: 'field-type:app.ean', definition: { kind: 'field-type', id: 'app.ean', title: 'EAN', base: 'code', formats: ['ean8'] } as never }))
    FIELDS.push({ name: 'own', label: 'Own', type: 'app.ean' })
    const { input, user } = await edit('own', undefined, fake)
    await user.type(input, '96385074{Enter}')
    expect(await screen.findByText('Valid EAN-8 code')).toBeInTheDocument()
    FIELDS.pop()
  })
})

describe('link', () => {
  it('only a verified https link opens outside; with anything else the button cannot be used', async () => {
    const { input, user } = await edit('link')
    await user.type(input, 'http://a.com')
    expect(screen.getByRole('button', { name: 'Open' })).toBeDisabled()
    await user.tab()
    expect(await screen.findByText('VillApps only opens links that start with https://')).toBeInTheDocument()
    await user.clear(input)
    await user.type(input, 'https://a.com/x')
    const open = screen.getByRole('link', { name: 'Open' })
    expect(open).toHaveAttribute('href', 'https://a.com/x')
    expect(open).toHaveAttribute('target', '_blank')
    expect(open).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('the cell shows the domain; a value that is not a link, as text', async () => {
    cell('link', 'https://docs.example.com/a')
    expect(await screen.findByRole('link', { name: 'docs.example.com' })).toHaveAttribute('href', 'https://docs.example.com/a')
    cell('link', 'javascript:alert(1)')
    expect((await screen.findByText('javascript:alert(1)')).closest('a')).toBeNull()
  })
})

describe('location', () => {
  it('by hand: the stored form comes from what was typed, and what is not a location is sent as is and reported', async () => {
    const { input, user, last } = await edit('place')
    await user.type(input, '19.4300, -99.10')
    expect(input).toHaveValue('19.4300, -99.10')
    expect(last()).toBe('19.43,-99.1')
    await user.tab()
    expect(input).toHaveValue('19.43, -99.1')
    await user.clear(input)
    expect(last()).toBe('')
    await user.type(input, '95, 0')
    await user.tab()
    expect(last()).toBe('95, 0')
    expect(await screen.findByText(/Type latitude and longitude/)).toBeInTheDocument()
  })

  it('accuracy and time are shown; typing removes them', async () => {
    const { input, user, last } = await edit('place', '19.43,-99.1,12,2026-11-28T10:00:00Z')
    expect(input).toHaveValue('19.43, -99.1')
    expect(screen.getByText('Accuracy: ± 12 m')).toBeInTheDocument()
    expect(screen.getByText(/^Captured:/)).toBeInTheDocument()
    await user.type(input, '5')
    expect(last()).toBe('19.43,-99.15')
    expect(screen.queryByText(/Accuracy/)).toBeNull()
  })

  it('"Use where I am" asks the engine and sets the value without saving', async () => {
    const fake = engine()
    fake.devices.location = { value: '1.5,2.25,8,2026-11-28T10:00:00Z', at: '2026-11-28T10:00:00Z' }
    const get = vi.fn()
    geolocation(get)
    const { user, last, input, submit } = await edit('place', '9,9', fake)
    await user.click(screen.getByRole('button', { name: 'Use where I am' }))
    await waitFor(() => expect(last()).toBe('1.5,2.25,8,2026-11-28T10:00:00Z'))
    expect(input).toHaveValue('1.5, 2.25')
    expect(get).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
  })

  it('if the engine answers devices_unavailable (or does not read devices), the browser provides it', async () => {
    geolocation((ok) => ok({ coords: { latitude: 3, longitude: 4, accuracy: 5 }, timestamp: Date.parse('2026-11-28T10:00:00Z') } as never))
    const first = await edit('place')
    await first.user.click(screen.getByRole('button', { name: 'Use where I am' }))
    await waitFor(() => expect(first.last()).toBe('3,4,5,2026-11-28T10:00:00Z'))
    first.unmount()
    const fake = engine()
    fake.capabilities = ['records']
    const second = await edit('place', undefined, fake)
    await second.user.click(screen.getByRole('button', { name: 'Use where I am' }))
    await waitFor(() => expect(second.last()).toBe('3,4,5,2026-11-28T10:00:00Z'))
    expect(fake.requests.some((r) => r.path === '/v1/devices/location')).toBe(false)
  })

  it('another engine rejection is reported as is, without going to the browser; and the browser says why it could not', async () => {
    const fake = engine()
    fake.devices.location = { rule: 'device_no_permission', message: 'Allow it in Settings.' }
    const get = vi.fn()
    geolocation(get)
    const first = await edit('place', undefined, fake)
    await first.user.click(screen.getByRole('button', { name: 'Use where I am' }))
    expect(await screen.findByText('Allow it in Settings.')).toBeInTheDocument()
    expect(get).not.toHaveBeenCalled()
    first.unmount()

    geolocation((_ok, fail) => fail!({ code: 1, PERMISSION_DENIED: 1 } as never))
    const second = await edit('place')
    await second.user.click(screen.getByRole('button', { name: 'Use where I am' }))
    expect(await screen.findByText(/does not have permission/)).toBeInTheDocument()
    second.unmount()

    Reflect.deleteProperty(navigator, 'geolocation')
    const third = await edit('place')
    await third.user.click(screen.getByRole('button', { name: 'Use where I am' }))
    expect(await screen.findByText(/cannot give its location/)).toBeInTheDocument()
    expect(third.seen).toEqual([])
  })

  it('with a point it opens on a map, outside the window; without one there is no link', async () => {
    const { input, user } = await edit('place', '19.43,-99.1,12,2026-11-28T10:00:00Z')
    const map = screen.getByRole('link', { name: 'Open in maps' })
    expect(map).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=19.43%2C-99.1')
    expect(map).toHaveAttribute('target', '_blank')
    expect(map).toHaveAttribute('rel', expect.stringContaining('noopener'))
    await user.clear(input)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('the cell: five decimals', async () => {
    cell('place', '19.432608,-99.133209,12,2026-11-28T10:00:00Z')
    expect(await screen.findByText('19.43261, -99.13321')).toBeInTheDocument()
  })
})

describe('nfc', () => {
  it('reader as keyboard (Enter does not save) and the notice for what does not fit', async () => {
    const { input, user, submit, last } = await edit('tag')
    await user.type(input, '04:A2:FF{Enter}')
    expect(last()).toBe('04:A2:FF')
    expect(submit).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: 'x'.repeat(131) } })
    expect(await screen.findByText(/up to 130 bytes/)).toBeInTheDocument()
  })
})

describe('reading', () => {
  it('on the computer it is shown, not typed', async () => {
    const { input, container } = await edit('tilt', '12.5,2026-11-28T10:00:00Z,sensor')
    expect(input.tagName).toBe('OUTPUT')
    expect(input.textContent).toMatch(/^12\.5° · .* · sensor$/)
    expect(container.querySelector('input')).toBeNull()
  })

  it('with no reading it says so; and each form is read', async () => {
    await edit('tilt')
    expect(screen.getByText('No reading. It is measured with the phone.')).toBeInTheDocument()
    expect(readingText('95', 'inclination', 'en', t('en'))).toBe('95° · outside the range')
    expect(readingText('5,2026-11-28T10:00:00Z,sensor,f=2', 'inclination', 'es', t('es'))).toBe('5° · versión más nueva')
    expect(readingText('1234', 'steps', 'en', t('en'))).toBe('1,234 steps · manual, no time')
    expect(readingText('10.5,2026-11-28T10:00:00Z,sensor,prec=3,ref=elipsoide', 'altitude', 'en', t('en'))).toMatch(/^10\.5 m ± 3 m · ellipsoid · /)
    expect(readingText('basura', 'steps', 'en', t('en'))).toBe('basura')
  })
})

describe('bluetooth and serial', () => {
  const READING = { value: '12.5,2026-11-28T10:00:00Z,aparato,u=kg', display: '12.5 kg' }

  it('mode read: reads from the device and sets the value, without saving', async () => {
    const fake = engine()
    fake.devices.define(SCREEN, 'weight', { answer: READING })
    const { user, input, last, submit } = await edit('weight', undefined, fake)
    expect(screen.queryByRole('button', { name: 'Listen' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Read' }))
    await waitFor(() => expect(last()).toBe(READING.value))
    expect(input).toHaveValue('12.5')
    expect(screen.getByText(/^12\.5 kg · .* · from the device$/)).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()
  })

  it('with several devices the person picks one, it is remembered and can be changed', async () => {
    const fake = engine()
    fake.devices.define(SCREEN, 'weight', { names: ['Scale A', 'Scale B'], answer: READING })
    const { user, last } = await edit('weight', undefined, fake)
    await user.click(screen.getByRole('button', { name: 'Read' }))
    const group = await screen.findByRole('group', { name: 'Choose the device' })
    await user.click(within(group).getByRole('button', { name: 'Scale B' }))
    await waitFor(() => expect(last()).toBe(READING.value))
    await user.click(await screen.findByRole('button', { name: 'Read' }))
    await waitFor(() => expect(fake.devices.calls.map((c) => c.device)).toEqual([null, 'Scale B', 'Scale B']))
    await user.click(await screen.findByRole('button', { name: 'Change device' }))
    await user.click(screen.getByRole('button', { name: 'Read' }))
    expect(await screen.findByRole('group', { name: 'Choose the device' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('a rejection is reported with its rule and the value does not change', async () => {
    const fake = engine()
    fake.devices.define(SCREEN, 'weight', { answer: { rule: 'device_busy', message: 'Another program holds it.' } })
    const { user, seen } = await edit('weight', '1', fake)
    await user.click(screen.getByRole('button', { name: 'Read' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Another program holds it. device_busy')
    expect(seen).toEqual([])
  })

  it('mode listen: the incoming value is shown, Take sets it and releases the device; Stop and close also release it', async () => {
    const fake = engine()
    fake.devices.define(SCREEN, 'temp', { answer: READING })
    const { user, last, unmount } = await edit('temp', undefined, fake)
    expect(screen.queryByRole('button', { name: 'Read' })).toBeNull()
    const listening = () => waitFor(() => expect(fake.devices.listening(SCREEN, 'temp')).toBe(true))
    const released = () => waitFor(() => expect(fake.devices.listening(SCREEN, 'temp')).toBe(false))
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    await listening()
    expect(screen.getByRole('button', { name: 'Take' })).toBeDisabled()
    fake.devices.emit(SCREEN, 'temp', 'state', { state: 'pairing', device: null })
    expect(await screen.findByText('The device asks you to confirm pairing.')).toBeInTheDocument()
    fake.devices.emit(SCREEN, 'temp', 'reading', { value: '36.5,2026-11-28T10:00:00Z,aparato', display: '36.5 °C' })
    fake.devices.emit(SCREEN, 'temp', 'reading', { value: '36.6,2026-11-28T10:00:01Z,aparato', display: '36.6 °C' })
    expect(await screen.findByText('36.6 °C')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Take' }))
    expect(last()).toBe('36.6,2026-11-28T10:00:01Z,aparato')
    await released()

    await user.click(screen.getByRole('button', { name: 'Listen' }))
    await listening()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    await released()
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    await listening()
    fake.devices.emit(SCREEN, 'temp', 'error', { rule: 'device_disconnected', message: 'It went away.' })
    expect(await screen.findByRole('alert')).toHaveTextContent('It went away. device_disconnected')
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    await listening()
    unmount()
    await released()
  })

  it('by hand: what is typed is stored as a literal with hand origin; what does not match the format does not pass as valid', async () => {
    const { input, user, last, submit } = await edit('weight')
    await user.type(input, '12,50')
    expect(last()).toMatch(/^12\.5,\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z,mano,u=kg$/)
    expect(input).toHaveValue('12,50')
    await user.type(input, 'x{Enter}')
    expect(last()).toBe('12,50x,')
    expect(screen.getByText('Type a number, for example 36.6.')).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()
    await user.clear(input)
    expect(last()).toBe('')
  })

  it('text: it is escaped on save and shown as it was written', async () => {
    const { input, user, last } = await edit('raw')
    await user.type(input, 'a,b')
    expect(last()).toMatch(/^a%2Cb,.*,mano$/)
    expect(input).toHaveValue('a,b')
  })

  it('with no devices in the engine, or read-only, there are no buttons', async () => {
    const fake = engine()
    fake.capabilities = ['records']
    const first = await edit('weight', undefined, fake)
    expect(screen.queryByRole('button', { name: 'Read' })).toBeNull()
    first.unmount()
    await edit('weight', '1', engine(), { disabled: true })
    expect(screen.queryByRole('button', { name: 'Read' })).toBeNull()
  })

  it('the cell: value and unit; a text that looks like a number, as is', async () => {
    cell('weight', READING.value)
    expect(await screen.findByText('12.5 kg')).toBeInTheDocument()
    expect(deviceText('007', 'en', t('en'), false)).toBe('007')
    // The time is written as the language writes it: 24 hours in Spanish, 12 in English, with Latin digits in all of them.
    const at = '1,2026-11-28T22:05:00Z,aparato'
    const hour = new Date('2026-11-28T22:05:00Z').getHours()
    expect(deviceText(at, 'es', t('es'), true)).toContain(`${String(hour).padStart(2, '0')}:05`)
    expect(deviceText(at, 'es', t('es'), true)).not.toMatch(/[ap]\.\s?m\./)
    expect(deviceText(at, 'en', t('en'), true)).toMatch(/:05.(AM|PM)/)
    expect(deviceText(at, 'ar', t('ar'), true)).toContain(':05')
    expect(deviceText('no,es', 'en', t('en'), true)).toBe('no,es')
    expect(deviceText('1,2026-11-28T10:00:00Z,mano,f=2', 'en', t('en'), true)).toBe('1,2026-11-28T10:00:00Z,mano,f=2')
    expect(deviceText(READING.value, 'ru', t('ru'), true)).toMatch(/^12,5 kg · .* · с устройства$/)
  })
})
