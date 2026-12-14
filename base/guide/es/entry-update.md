# Un formulario para un registro que ya existe

Una entrada cuyo formulario llena un registro creado antes dentro de la app, como el formulario de antes de una cita;
parte de `entry.md`.

Una entrada es un archivo `app/entries/<nombre>.json` (un átomo `entry`) que dice a qué pantalla de captura escribe y
qué campos acepta; una persona crea una liga de ella, y quien tiene la liga escribe esos campos y no lee nada
(`entry.md`).

El formulario de antes de la consulta tiene que quedar junto a su cita. Una entrada **no puede escribir relaciones**,
así que el registro se crea antes, dentro de la app y ya apuntando a su cita, y la liga se ata a ese registro: la
entrada dice `"writes": "update"`.

```json file=app/screens/appointments/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.appointments",
  "title": { "en": "Appointments", "es": "Citas" },
  "table": "appointments",
  "fields": [
    { "name": "patient", "label": { "en": "Patient", "es": "Paciente" }, "type": "text", "required": true, "max": 120 },
    { "name": "at", "label": { "en": "When", "es": "Cuándo" }, "type": "datetime", "required": true }
  ],
  "list": { "columns": ["at", "patient"], "order": { "column": "at", "dir": "desc" } }
}
```

```json file=app/screens/intakes/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.intakes",
  "title": { "en": "Before the visit", "es": "Antes de la consulta" },
  "table": "intakes",
  "fields": [
    { "name": "appointment", "label": { "en": "Appointment", "es": "Cita" }, "type": "relation", "relation": { "screen": "app.appointments", "display": ["patient"] }, "required": true },
    { "name": "reason", "label": { "en": "Reason for the visit", "es": "Motivo de la consulta" }, "type": "text", "max": 1000 },
    { "name": "since", "label": { "en": "Since when", "es": "Desde cuándo" }, "type": "date" },
    { "name": "first_visit", "label": { "en": "Is it your first visit?", "es": "¿Es su primera consulta?" }, "type": "boolean" }
  ],
  "list": { "columns": ["appointment", "reason", "first_visit"], "order": { "column": "id", "dir": "desc" } }
}
```

```json file=app/entries/intake.json
{
  "$schema": "../../base/schemas/entry.schema.json",
  "kind": "entry",
  "id": "app.intake",
  "title": { "en": "Before your visit", "es": "Antes de su consulta" },
  "description": { "en": "The patient fills it before the appointment.", "es": "La llena el paciente antes de la cita." },
  "mode": "form",
  "screen": "app.intakes",
  "writes": "update",
  "fields": ["reason", "since", "first_visit"],
  "intro": { "en": "It takes two minutes and helps us prepare.", "es": "Toma dos minutos y nos ayuda a prepararnos." },
  "expires": "7d",
  "uses": 1
}
```

- Los campos que llena el formulario **no** son `required` en la pantalla aquí, porque el registro existe antes de que
  lleguen.
- Las reglas que comparte todo formulario (los tipos de campo que acepta, `title` e `intro`, `expires`, `uses` y
  `limit_per_hour`) están en `entry.md`; el botón que crea la liga, en `entry-link-button.md`.
