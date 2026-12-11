import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

/** A scanner that sends two terminators in a row does not count the alert its own code just opened as read. */
export const DOUBLE_END_MS = 300

/** Does this key end the reading? Enter or Tab (without Shift), but not the Enter that confirms a composition. */
export function endsScan(event: KeyboardEvent): boolean {
  if (event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return false
  return event.key === 'Enter' || event.key === 'Tab'
}

interface Props {
  id: string
  /** `ready` delivers what was read; `busy` holds it for later; `alert` waits for the user to continue (Enter). */
  mode: 'ready' | 'busy' | 'alert'
  /** Changes to take the focus again. */
  focusKey: unknown
  onRead: (text: string) => void
  onContinue: () => void
}

/**
 * The field a keyboard scanner (or the user) types into: Enter or Tab with text end the reading. Whatever arrives
 * while saving or searching is not lost: it is delivered, in order, when ready again.
 */
export function ScanInput({ id, mode, focusKey, onRead, onContinue }: Props) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const waiting = useRef<string[]>([])
  const lastEnd = useRef(-Infinity)

  useEffect(() => {
    input.current?.focus()
  }, [focusKey])

  useEffect(() => {
    if (mode !== 'ready') return
    const next = waiting.current.shift()
    if (next !== undefined) onRead(next)
    // It is delivered once ready, not every time `onRead` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, focusKey])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!endsScan(event)) return
    // Empty does nothing: Tab does not move the focus either, so the scanner does not land on a button.
    event.preventDefault()
    const read = text.trim()
    const glued = performance.now() - lastEnd.current < DOUBLE_END_MS
    if (read === '') {
      if (mode === 'alert' && !glued) onContinue()
      return
    }
    lastEnd.current = performance.now()
    setText('')
    if (mode === 'ready') onRead(read)
    else {
      waiting.current.push(read)
      if (mode === 'alert') onContinue()
    }
  }

  return <input ref={input} id={id} className="control scan-input" type="text" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} />
}
