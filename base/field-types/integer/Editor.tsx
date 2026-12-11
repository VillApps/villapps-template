import type { FieldEditorProps } from '../../ui/src/field-types'

export default function IntegerEditor({ field, value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  return (
    <input
      className="control"
      id={inputId}
      type="number"
      step={1}
      inputMode="numeric"
      min={field.min}
      max={field.max}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={value === undefined || value === null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
