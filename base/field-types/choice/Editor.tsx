import { useT } from '../../ui/src/i18n/I18n'
import type { FieldEditorProps } from '../../ui/src/field-types'

export default function ChoiceEditor({ field, value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const current = typeof value === 'string' ? value : ''
  const options = field.options ?? []
  // A stored value that is no longer in the list (the option was removed) is still shown, so it is not lost by accident.
  const extra = current !== '' && !options.includes(current) ? [current] : []
  return (
    <select
      className="control"
      id={inputId}
      value={current}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{t('field.choice.none')}</option>
      {[...options, ...extra].map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}
