# Correcting a frozen record

How a frozen record is corrected: with a second capture screen that points at it. It belongs to `kept-records.md`, where
a screen declares `keeping`; a record that reaches a `freeze` value is never edited, reopened or deleted again.

## A screen to correct

A frozen record is corrected by adding another record that points at it. It is an ordinary capture screen with a
`relation` to the first:

```json file=app/screens/case_note_corrections/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.case_note_corrections",
  "title": { "en": "Corrections", "es": "Correcciones" },
  "table": "case_note_corrections",
  "allows": ["create"],
  "fields": [
    { "name": "note", "label": { "en": "Note it corrects", "es": "Nota que corrige" }, "type": "relation", "required": true, "relation": { "screen": "app.case_notes", "display": ["subject"] } },
    { "name": "body", "label": { "en": "Correction", "es": "Corrección" }, "type": "text", "required": true, "max": 4000 }
  ],
  "list": { "columns": ["body", "created_at"] },
  "keeping": { "delete": "retire" }
}
```

With it in place, a frozen note lists its corrections next to it and offers “Add correction” to whoever may create
there. There is nothing else to write: any capture screen with a `relation` to the note shows up that way, with the
columns of its `list`. The AI adds one with its `capture` tool like any record, and answers a `record_frozen` refusal
that way, never by insisting. A record that a frozen or retired one points at is not deleted either (rule
`record_kept_reference`).

Both screens need their grants and menu entries like any other (`permissions.md`, `capture-screen.md`).
