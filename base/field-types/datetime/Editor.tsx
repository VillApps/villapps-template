import type { FieldEditorProps } from '../../ui/src/field-types'

const pad = (n: number) => String(n).padStart(2, '0')

/** RFC 3339 → the local value that `<input type="datetime-local">` understands. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** The control's local value → RFC 3339 with its offset (the engine requires an explicit time zone). */
export function fromLocalInput(local: string): string {
  if (local === '') return ''
  const date = new Date(local)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

export default function DatetimeEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  return (
    <input
      className="control"
      id={inputId}
      type="datetime-local"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={typeof value === 'string' ? toLocalInput(value) : ''}
      onChange={(e) => onChange(fromLocalInput(e.target.value))}
    />
  )
}
