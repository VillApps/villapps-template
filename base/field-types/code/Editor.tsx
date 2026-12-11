import { useState } from 'react'
import { checkCode, CODE_FORMAT_NAMES, latinInput } from '../../sdk'
import type { FieldEditorProps } from '../../ui/src/field-types'
import { leaveOnEnter } from '../../ui/src/fields/hooks'
import { useT } from '../../ui/src/i18n/I18n'

/** The code from a connected reader (it types like a keyboard) or typed by hand; on leaving the field it says whether the check digit passes. */
export default function CodeEditor({ field, value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const [focused, setFocused] = useState(false)
  const text = typeof value === 'string' ? value : ''
  const check = text.trim() === '' || focused ? null : checkCode(text, field.formats)
  const hintId = `${inputId}-hint`
  const names = (formats: (keyof typeof CODE_FORMAT_NAMES)[]) => formats.map((f) => CODE_FORMAT_NAMES[f]).join(', ')
  return (
    <div>
      <input
        className="control code-input"
        id={inputId}
        type="text"
        dir="ltr"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        disabled={disabled}
        aria-invalid={invalid || check?.ok === false || undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(' ')}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(latinInput(e.target.value))}
        onKeyDown={leaveOnEnter}
      />
      <div id={hintId} className="muted" aria-live="polite" data-check={check === null ? undefined : check.ok ? 'ok' : check.reason}>
        {check === null ? null : check.ok ? (check.format ? t('field.code.ok', { format: CODE_FORMAT_NAMES[check.format] }) : null) : t(`field.code.${check.reason}`, { formats: names(check.formats) })}
      </div>
    </div>
  )
}
