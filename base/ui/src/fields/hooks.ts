import { useState, type KeyboardEvent } from 'react'
import type { AppCurrency, AppDefinition, WriteValue } from '../../../sdk'
import { useAtomIndex } from '../engine/EngineContext'

/** The app's currency (`app.json`, `currency`). */
export function useAppCurrency(): AppCurrency | undefined {
  return (useAtomIndex().appAtom?.definition as unknown as AppDefinition | null | undefined)?.currency
}

/**
 * A code or tag reader types like a keyboard and ends with Enter: that Enter leaves the field and does not submit
 * the form. The Enter that confirms a composition (Chinese, Japanese) belongs to the composition.
 */
export function leaveOnEnter(e: KeyboardEvent<HTMLInputElement>): void {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return
  e.preventDefault()
  e.stopPropagation()
  e.currentTarget.blur()
}

/**
 * What is shown in a control whose saved value is written differently (a location, a device's literal): what was
 * typed as long as it is still theirs, and if the value changed elsewhere (a reading, "Use where I am"), the current one.
 */
export function useTyped(value: WriteValue | undefined, shown: (value: string) => string, onChange: (value: string) => void) {
  const current = typeof value === 'string' ? value : ''
  const [typed, setTyped] = useState<{ text: string; stored: string } | null>(null)
  const mine = typed !== null && typed.stored === current ? typed : null
  return {
    text: mine ? mine.text : current === '' ? '' : shown(current),
    /** `true` while what is shown is what was typed. */
    typing: mine !== null,
    type: (text: string, stored: string) => {
      setTyped({ text, stored })
      onChange(stored)
    },
    settle: () => setTyped(null),
  }
}
