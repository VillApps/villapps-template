import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { defaultCatalog, I18nProvider } from '../i18n/I18n'
import { Button } from './Button'
import { Empty } from './Empty'

const LANGUAGES = ['en', 'es', 'ar', 'hi', 'ru', 'zh-CN']

describe('Empty', () => {
  it('shows the title', () => {
    render(<Empty title="Nothing here yet" />)
    expect(screen.getByText('Nothing here yet')).toBeTruthy()
  })

  it('renders nothing extra without an action', () => {
    const { container } = render(<Empty title="Nothing" />)
    const root = container.firstElementChild!
    expect(root.children).toHaveLength(1)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows the action and it is reached with Tab and used with the keyboard', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(<Empty title="Nothing" action={<Button kind="primary" onClick={onClick}>Add one</Button>} />)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add one' }))
    await user.keyboard('{Enter}')
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('does not wrap itself in a live region', () => {
    render(<Empty title="Nothing" />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it.each(LANGUAGES)('works in %s (the document takes its direction)', (language) => {
    const title = defaultCatalog[language]?.['pieces.steps.next'] ?? ''
    expect(title).not.toBe('')
    render(
      <I18nProvider language={language} appLanguage={language}>
        <Empty title={title} action={<Button>{title}</Button>} />
      </I18nProvider>,
    )
    expect(document.documentElement.dir).toBe(language === 'ar' ? 'rtl' : 'ltr')
    expect(screen.getAllByText(title)).toHaveLength(2)
  })
})
