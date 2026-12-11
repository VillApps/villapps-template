import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { defaultCatalog, I18nProvider } from '../i18n/I18n'
import { Steps } from './Steps'
import type { Step } from './types'

/** Three steps; the first one has an uncontrolled input and is complete only once `name` is filled. */
function Wizard(props: { onFinish: () => void; language?: string }) {
  const [name, setName] = useState('')
  const steps: Step[] = [
    {
      title: 'Who',
      canContinue: name !== '',
      content: <input aria-label="Name" onChange={(e) => setName(e.target.value)} />,
    },
    { title: 'What', content: <input aria-label="Note" /> },
    { title: 'Done', content: <p>Ready</p> },
  ]
  return (
    <I18nProvider language={props.language ?? 'en'} appLanguage="en">
      <Steps steps={steps} onFinish={props.onFinish} />
    </I18nProvider>
  )
}

const primaries = () => document.querySelectorAll('button.primary:not([hidden])')

describe('Steps', () => {
  it('shows one step at a time with its position', () => {
    render(<Wizard onFinish={() => {}} />)
    expect(screen.getByText('Step 1 of 3')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Who' })).toBeTruthy()
    expect(screen.getByLabelText('Name')).toBeVisible()
    expect(screen.getByLabelText('Note')).not.toBeVisible() // mounted but hidden
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('does not advance while the step is incomplete and says why', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} />)
    const next = screen.getByRole('button', { name: 'Next' })
    expect(next).toBeDisabled()
    expect(next.getAttribute('aria-describedby')).toBe(screen.getByText('Fill in this step to continue.').id)
    await user.click(next)
    expect(screen.getByText('Step 1 of 3')).toBeTruthy()
    await user.type(screen.getByLabelText('Name'), 'Ana')
    expect(screen.queryByText('Fill in this step to continue.')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 2 of 3')).toBeTruthy()
  })

  it('keeps what was written when going back', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} />)
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByLabelText('Note'), 'hello')
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Step 1 of 3')).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect((screen.getByLabelText('Note') as HTMLInputElement).value).toBe('hello')
  })

  it('moves the focus to the title of the new step', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} />)
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'What' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Who' }))
  })

  it('finishes once on the last step, even with a double click or two Enters; going back turns Finish on again', async () => {
    const user = userEvent.setup()
    const onFinish = vi.fn()
    render(<Wizard onFinish={onFinish} />)
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    await user.dblClick(screen.getByRole('button', { name: 'Finish' }))
    expect(onFinish).toHaveBeenCalledTimes(1)
    await user.keyboard('{Enter}{Enter}')
    expect(onFinish).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Finish' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(onFinish).toHaveBeenCalledTimes(2)
  })

  it('a double click on Next before the last step goes one step and does not finish', async () => {
    const user = userEvent.setup()
    const onFinish = vi.fn()
    render(<Wizard onFinish={onFinish} />)
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.dblClick(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 3 of 3')).toBeInTheDocument()
    expect(onFinish).not.toHaveBeenCalled()
  })

  it('after finishing, the focus is on the step title, not lost', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} />)
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }))
  })

  it('has one primary button at any time', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} />)
    expect(primaries()).toHaveLength(1)
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(primaries()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(primaries()).toHaveLength(1)
  })

  it('works with the keyboard alone', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} />)
    await user.tab()
    await user.keyboard('Ana')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next' }))
    await user.keyboard('{Enter}')
    expect(screen.getByText('Step 2 of 3')).toBeTruthy()
    await user.tab() // title is focusable by script only; next stop is the note input
    expect(document.activeElement).toBe(screen.getByLabelText('Note'))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Back' }))
    await user.keyboard(' ')
    expect(screen.getByText('Step 1 of 3')).toBeTruthy()
  })

  it('clamps when the steps shrink and renders nothing without steps', () => {
    const three: Step[] = [1, 2, 3].map((n) => ({ title: `S${n}`, content: <p>{n}</p> }))
    const { container, rerender } = render(<Steps steps={three} onFinish={() => {}} />)
    expect(container.querySelector('.steps')).not.toBeNull()
    rerender(<Steps steps={three.slice(0, 1)} onFinish={() => {}} />)
    expect(screen.getByText('Step 1 of 1')).toBeTruthy()
    rerender(<Steps steps={[]} onFinish={() => {}} />)
    expect(container.innerHTML).toBe('')
  })

  it.each(['en', 'es', 'ar', 'hi', 'ru', 'zh-CN'])('reads its texts in %s', async (language) => {
    const user = userEvent.setup()
    const messages = defaultCatalog[language]!
    render(<Wizard onFinish={() => {}} language={language} />)
    const position = (n: number) => messages['pieces.steps.position']!.replace('{n}', String(n)).replace('{total}', '3')
    expect(screen.getByText(position(1))).toBeTruthy()
    expect(screen.getByText(messages['pieces.steps.incomplete']!)).toBeTruthy()
    expect(screen.getByRole('button', { name: messages['pieces.steps.next']! })).toBeDisabled()
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: messages['pieces.steps.next']! }))
    expect(screen.getByText(position(2))).toBeTruthy()
    expect(screen.getByRole('button', { name: messages['pieces.steps.back']! })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: messages['pieces.steps.next']! }))
    expect(screen.getByRole('button', { name: messages['pieces.steps.finish']! })).toBeTruthy()
  })

  it('works in right-to-left', async () => {
    const user = userEvent.setup()
    render(<Wizard onFinish={() => {}} language="ar" />)
    expect(document.documentElement.dir).toBe('rtl')
    await user.type(screen.getByLabelText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: defaultCatalog.ar!['pieces.steps.next']! }))
    const back = screen.getByRole('button', { name: defaultCatalog.ar!['pieces.steps.back']! })
    const next = screen.getByRole('button', { name: defaultCatalog.ar!['pieces.steps.next']! })
    // Back comes first in the document, so it sits at the inline start (the right in rtl).
    expect(back.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(back)
    expect(screen.getByRole('heading', { level: 2, name: 'Who' })).toBeTruthy()
  })
})
