import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { Chip } from './Chip'
import { cssMeasureFindings } from '../../../bin/measures.mjs'
import en from '../i18n/messages.en.json'
import es from '../i18n/messages.es.json'
import ar from '../i18n/messages.ar.json'
import hi from '../i18n/messages.hi.json'
import ru from '../i18n/messages.ru.json'
import zh from '../i18n/messages.zh-CN.json'

const catalogs: Record<string, Record<string, string>> = { en, es, ar, hi, ru, 'zh-CN': zh }

function inLanguage(language: string, ui: ReactNode) {
  return render(
    <I18nProvider language={language} appLanguage="en">
      {ui}
    </I18nProvider>,
  )
}

describe('Chip', () => {
  it('without optional props it is a plain label, not focusable', () => {
    inLanguage('en', <Chip>Paid</Chip>)
    expect(screen.getByText('Paid')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('selectable: aria-pressed follows selected and Space and Enter call onSelect once each', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    const { rerender } = inLanguage('en', <Chip onSelect={onSelect}>Paid</Chip>)
    const button = screen.getByRole('button', { name: 'Paid' })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    await user.tab()
    expect(document.activeElement).toBe(button)
    await user.keyboard(' ')
    expect(onSelect).toHaveBeenCalledTimes(1)
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledTimes(2)
    rerender(
      <I18nProvider language="en" appLanguage="en">
        <Chip selected onSelect={onSelect}>Paid</Chip>
      </I18nProvider>,
    )
    expect(screen.getByRole('button', { name: 'Paid' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('a click toggles through a controlled parent', async () => {
    const user = userEvent.setup()
    function Parent() {
      const [on, setOn] = useState(false)
      return <Chip selected={on} onSelect={() => setOn(!on)}>Paid</Chip>
    }
    inLanguage('en', <Parent />)
    await user.click(screen.getByRole('button', { name: 'Paid' }))
    expect(screen.getByRole('button', { name: 'Paid' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('removable: a button named "Remove <text>" calls onRemove', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    inLanguage('en', <Chip onRemove={onRemove}>Paid</Chip>)
    await user.click(screen.getByRole('button', { name: 'Remove Paid' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('removable with non-text content takes the rendered text for its name', () => {
    inLanguage('en', <Chip onRemove={() => {}}><b>Very</b> late</Chip>)
    expect(screen.getByRole('button', { name: 'Remove Very late' })).toBeTruthy()
  })

  it('selectable and removable are two separate buttons, never nested', () => {
    inLanguage('en', <Chip selected onSelect={() => {}} onRemove={() => {}}>Paid</Chip>)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]!.contains(buttons[1]!)).toBe(false)
    expect(buttons[1]!.contains(buttons[0]!)).toBe(false)
  })

  it.each(Object.keys(catalogs))('the remove name comes from the catalog in %s', (language) => {
    inLanguage(language, <Chip onRemove={() => {}}>Paid</Chip>)
    const expected = catalogs[language]!['pieces.chip.remove']!.replace('{label}', 'Paid')
    expect(screen.getByRole('button', { name: expected })).toBeTruthy()
  })

  it('renders and works in right-to-left', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    inLanguage('ar', <Chip selected onSelect={() => {}} onRemove={onRemove}>مدفوع</Chip>)
    expect(document.documentElement.dir).toBe('rtl')
    await user.click(screen.getByRole('button', { name: ar['pieces.chip.remove'].replace('{label}', 'مدفوع') }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('its CSS has no loose measures', () => {
    const css = readFileSync(resolve(process.cwd(), 'base/ui/src/pieces/chip.css'), 'utf8')
    expect(cssMeasureFindings(css, 'chip.css')).toEqual([])
  })
})
