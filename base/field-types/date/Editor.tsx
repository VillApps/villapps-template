import type { FieldEditorProps } from '../../ui/src/field-types'

export default function DateEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  return (
    <input
      className="control"
      id={inputId}
      type="date"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
