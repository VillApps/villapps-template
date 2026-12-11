import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { defaultCatalog, I18nProvider } from '../i18n/I18n'
import { Button } from './Button'

const LANGUAGES = ['en', 'es', 'ar', 'hi', 'ru', 'zh-CN']

describe('Button', () => {
  it('draws the three kinds with the right class', () => {
    render(
      <>
        <Button>Normal</Button>
        <Button kind="primary">Main</Button>
        <Button kind="danger">Delete</Button>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Normal' }).className).toBe('')
    expect(screen.getByRole('button', { name: 'Main' })).toHaveProperty('className', 'primary')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveProperty('className', 'danger')
  })

  it('is type button by default and can be submit', () => {
    render(
      <>
        <Button>One</Button>
        <Button type="submit">Two</Button>
      </>,
    )
    expect(screen.getByRole('button', { name: 'One' })).toHaveProperty('type', 'button')
    expect(screen.getByRole('button', { name: 'Two' })).toHaveProperty('type', 'submit')
  })

  it('does not submit a form unless it is submit', async () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Button>Plain</Button>
      </form>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Plain' }))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('passes through the other attributes', () => {
    render(
      <Button name="save" aria-label="Save it" aria-pressed="true">
        S
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Save it' })
    expect(button).toHaveProperty('name', 'save')
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('does not fire onClick when disabled, not even with the keyboard', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Go
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Go' })
    await userEvent.click(button)
    button.focus()
    await userEvent.keyboard('{Enter} ')
    expect(onClick).not.toHaveBeenCalled()
  })

  it('is reached with Tab and activated with Enter and Space', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(<Button onClick={onClick}>Go</Button>)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Go' }))
    await user.keyboard('{Enter}')
    expect(onClick).toHaveBeenCalledTimes(1)
    await user.keyboard(' ')
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it.each(LANGUAGES)('works in %s (the document takes its direction)', async (language) => {
    const onClick = vi.fn()
    const label = defaultCatalog[language]?.['pieces.steps.next'] ?? ''
    expect(label).not.toBe('')
    render(
      <I18nProvider language={language} appLanguage={language}>
        <Button kind="primary" onClick={onClick}>
          {label}
        </Button>
      </I18nProvider>,
    )
    expect(document.documentElement.dir).toBe(language === 'ar' ? 'rtl' : 'ltr')
    await userEvent.click(screen.getByRole('button', { name: label }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
