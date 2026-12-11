# A field type of your own

"Show the risk as a coloured badge in every list." A field type of your own is a folder
`app/field-types/<name>/`: its rules (`type.json`) and, optionally, how it is drawn in lists (`Cell.tsx`), how it is
edited in forms (`Editor.tsx`) and its texts (`messages.json`). A field uses it with `"type": "app.<name>"`.

```json file=app/field-types/risk_level/type.json
{
  "$schema": "../../../base/schemas/field-type.schema.json",
  "kind": "field-type",
  "id": "app.risk_level",
  "title": { "en": "Risk level", "es": "Nivel de riesgo" },
  "description": { "en": "Low, medium or high, shown as a colour.", "es": "Bajo, medio o alto, mostrado como color." },
  "base": "choice",
  "options": ["low", "medium", "high"]
}
```

- `base` is one of the types the engine stores. The rules of the type (`options`, `min`, `max`, `pattern`,
  `decimals`, only those that apply to its base) are enforced by the engine on every write; the screen code is never
  read by the engine.
- A field that uses the type takes its rules from it and may add only `required`, `default` and, on a relation, its
  `relation` target.

```tsx file=app/field-types/risk_level/Cell.tsx
import type { FieldCellProps } from '@villapps/base'

const COLOURS: Record<string, string> = {
  low: 'var(--ok-bg)',
  medium: 'var(--warn-bg)',
  high: 'var(--error-bg)',
}

export default function RiskLevelCell({ value }: FieldCellProps) {
  if (typeof value !== 'string' || value === '') return null
  return <span style={{ background: COLOURS[value], padding: '0 var(--space-3)', borderRadius: 'var(--radius)' }}>{value}</span>
}
```

```tsx file=app/field-types/risk_level/Editor.tsx
import { useT, type FieldEditorProps } from '@villapps/base'

export default function RiskLevelEditor({ field, value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const current = typeof value === 'string' ? value : ''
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
      <option value="">{t('risk_level.none')}</option>
      {(field.options ?? []).map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}
```

```json file=app/field-types/risk_level/messages.json
{
  "en": { "risk_level.none": "(no risk set)" },
  "es": { "risk_level.none": "(sin riesgo)" }
}
```

Then a field uses it, in any capture screen:

```json fragment=field
{ "name": "severity", "label": { "en": "Severity", "es": "Gravedad" }, "type": "app.risk_level" }
```

## How the base uses it

- `Editor.tsx` receives `FieldEditorProps` (the value in its written form, `onChange`, `inputId` for the label,
  `invalid` when the engine rejected the last value) and `Cell.tsx` receives `FieldCellProps` (the value as read and
  the whole record). Import both types from `@villapps/base`.
- Each part is optional. Without `Editor.tsx` the field is edited like its base type; without `Cell.tsx` it is shown
  like its base type.
- Each part loads apart inside its own error boundary: a broken `Editor.tsx` shows its error next to the field and the
  rest of the form still saves; a broken `Cell.tsx` shows `!` in its cell.
- `messages.json` maps each language to its texts, which `useT()` finds.

## Before you rely on it

Run `npm run check`. The engine stores and validates a field of an own type as its base type plus the type's
constraints (pattern, min, max, options, decimals), on every path that writes. A screen that names a type that does not
exist gets an `unknown_reference` error on that field; a broken `type.json` keeps its last valid version and the error
names the file, the field and the rule. Narrowing the base type of a type that screens already use is refused with
`type_change_narrows` and the type keeps its last valid version.
