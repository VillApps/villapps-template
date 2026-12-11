import { nfcText } from '../../sdk'
import type { FieldEditorProps } from '../../ui/src/field-types'
import { leaveOnEnter } from '../../ui/src/fields/hooks'
import { useT } from '../../ui/src/i18n/I18n'

/** The text of a tag: from a connected reader (it types like a keyboard) or typed by hand. */
export default function NfcEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const text = typeof value === 'string' ? value : ''
  const wrong = text.trim() !== '' && nfcText(text) === null
  const hintId = `${inputId}-hint`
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
        aria-invalid={invalid || wrong || undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(' ')}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={leaveOnEnter}
      />
      <div id={hintId} className="muted" aria-live="polite">
        {wrong ? t('field.nfc.invalid') : null}
      </div>
    </div>
  )
}
