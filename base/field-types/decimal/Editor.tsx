import { useT } from '../../ui/src/i18n/I18n'
import type { FieldEditorProps } from '../../ui/src/field-types'

// The decimal travels as exact text: nothing goes through a floating-point number.
export default function DecimalEditor({ field, value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const decimals = field.decimals ?? 2
  return (
    <input
      className="control"
      id={inputId}
      type="text"
      inputMode="decimal"
      placeholder={t('field.decimal.placeholder', { decimals })}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={value === undefined || value === null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
