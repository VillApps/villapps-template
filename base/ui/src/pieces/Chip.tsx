import { useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../i18n/I18n'
import type { ChipProps } from './types'
import './chip.css'

/**
 * A chip: a label, one that can be picked (`onSelect`) or one that can be removed (`onRemove`). The two buttons are
 * siblings, never nested. The chip carries its own spacing, so several side by side wrap without CSS from the app.
 */
export function Chip({ children, selected, onSelect, onRemove }: ChipProps) {
  const t = useT()
  const labelRef = useRef<HTMLSpanElement>(null)
  // The name of the remove button: the text itself, or the rendered text when the content is not plain text.
  const plain = typeof children === 'string' || typeof children === 'number' ? String(children) : undefined
  const [rendered, setRendered] = useState('')
  useLayoutEffect(() => {
    if (plain === undefined) setRendered(labelRef.current?.textContent?.trim() ?? '')
  })
  const label = plain ?? rendered

  const text = (
    <span ref={labelRef} className="vp-chip-text">
      {children}
    </span>
  )
  const classes = ['vp-chip', onSelect && selected ? 'vp-chip-selected' : ''].filter(Boolean).join(' ')
  return (
    <span className={classes}>
      {onSelect ? (
        <button type="button" className="vp-chip-main" aria-pressed={!!selected} onClick={onSelect}>
          {text}
        </button>
      ) : (
        text
      )}
      {onRemove && (
        <button type="button" className="vp-chip-remove" aria-label={t('pieces.chip.remove', { label })} onClick={onRemove}>
          <span aria-hidden="true">×</span>
        </button>
      )}
    </span>
  )
}
