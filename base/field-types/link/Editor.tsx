import { useState } from 'react'
import { parseLink } from '../../sdk'
import type { FieldEditorProps } from '../../ui/src/field-types'
import { ExternalLink } from '../../ui/src/fields/ExternalLink'
import { useT } from '../../ui/src/i18n/I18n'

export default function LinkEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const [focused, setFocused] = useState(false)
  const text = typeof value === 'string' ? value : ''
  const link = parseLink(text)
  const wrong = !focused && text.trim() !== '' && !link
  const hintId = `${inputId}-hint`
  return (
    <div>
      <div className="link-editor">
        <input
          className="control"
          id={inputId}
          type="text"
          dir="ltr"
          inputMode="url"
          placeholder="https://…"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={disabled}
          aria-invalid={invalid || wrong || undefined}
          aria-describedby={[describedBy, hintId].filter(Boolean).join(' ')}
          value={text}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value)}
        />
        {link ? (
          <ExternalLink link={link} className="button">
            {t('field.link.open')}
          </ExternalLink>
        ) : (
          <button type="button" disabled>
            {t('field.link.open')}
          </button>
        )}
      </div>
      <div id={hintId} className="muted" aria-live="polite">
        {wrong ? t('field.link.invalid') : null}
      </div>
    </div>
  )
}
