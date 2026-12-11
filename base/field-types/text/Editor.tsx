import type { FieldEditorProps } from '../../ui/src/field-types'

export default function TextEditor({ field, value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const text = typeof value === 'string' ? value : ''
  const long = (field.max ?? 0) > 255 || text.includes('\n')
  const common = {
    id: inputId,
    value: text,
    disabled,
    maxLength: field.max,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
  }
  return long ? (
    <textarea className="control" rows={4} {...common} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <input className="control" type="text" {...common} onChange={(e) => onChange(e.target.value)} />
  )
}
