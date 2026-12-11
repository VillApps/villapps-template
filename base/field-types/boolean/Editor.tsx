import type { FieldEditorProps } from '../../ui/src/field-types'

export default function BooleanEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  return (
    <input
      className="check"
      id={inputId}
      type="checkbox"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      checked={value === true}
      onChange={(e) => onChange(e.target.checked)}
    />
  )
}
