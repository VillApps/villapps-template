# A form for a record that already exists

An entry whose form fills a record created first inside the app, like the form before an appointment; part of
`entry.md`.

An entry is a file `app/entries/<name>.json` (an `entry` atom) that says which capture screen it writes and which fields
it accepts; a person makes a link of it, and whoever has the link writes those fields and reads nothing (`entry.md`).

The form before a visit has to end up next to its appointment. An entry **cannot write relations**, so the record is
created first, inside the app and already pointing to its appointment, and the link is tied to that record: the entry
says `"writes": "update"`.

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

- The fields the form fills are **not** `required` in the screen here, because the record exists before they arrive.
- The rules every form shares (the field types it accepts, `title` and `intro`, `expires`, `uses` and
  `limit_per_hour`) are in `entry.md`; the button that makes the link, in `entry-link-button.md`.
