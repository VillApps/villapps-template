# Un tipo de campo propio

«Muestra el riesgo como una etiqueta de color en todas las listas.» Un tipo de campo propio es una carpeta
`app/field-types/<nombre>/`: sus reglas (`type.json`) y, si quieres, cómo se dibuja en las listas (`Cell.tsx`), cómo se
edita en los formularios (`Editor.tsx`) y sus textos (`messages.json`). Un campo lo usa con `"type": "app.<nombre>"`.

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

- `base` es uno de los tipos que guarda el motor. Las reglas del tipo (`options`, `min`, `max`, `pattern`,
  `decimals`, solo las que aplican a su base) las hace valer el motor en cada escritura; el motor nunca lee el código
  de pantalla.
- Un campo que usa el tipo toma de él sus reglas y solo puede agregar `required`, `default` y, sobre una relación, su
  destino `relation`.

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

Luego un campo lo usa, en cualquier pantalla de captura:

```json fragment=field
{ "name": "severity", "label": { "en": "Severity", "es": "Gravedad" }, "type": "app.risk_level" }
```

## Cómo lo usa la base

- `Editor.tsx` recibe `FieldEditorProps` (el valor en su forma de escritura, `onChange`, `inputId` para la etiqueta,
  `invalid` cuando el motor rechazó el último valor) y `Cell.tsx` recibe `FieldCellProps` (el valor como se leyó y el
  registro entero). Importa los dos tipos de `@villapps/base`.
- Cada parte es opcional. Sin `Editor.tsx` el campo se edita como su tipo base; sin `Cell.tsx` se muestra como su tipo
  base.
- Cada parte se carga aparte dentro de su propio límite de error: un `Editor.tsx` roto muestra su error junto al campo
  y el resto del formulario se sigue guardando; un `Cell.tsx` roto muestra `!` en su celda.
- `messages.json` asigna a cada idioma sus textos, que `useT()` encuentra.

## Antes de contar con él

Corre `npm run check`. El motor guarda y valida un campo de un tipo propio como su tipo base más las restricciones del
tipo (patrón, mínimo, máximo, opciones, decimales), por todo camino que escribe. Una pantalla que nombra un tipo que no
existe recibe un error `unknown_reference` en ese campo; un `type.json` roto conserva su última versión válida y el error
nombra el archivo, el campo y la regla. Estrechar el tipo base de un tipo que ya usan pantallas se rechaza con
`type_change_narrows` y el tipo conserva su última versión válida.
