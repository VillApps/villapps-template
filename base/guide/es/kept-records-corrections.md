# Corregir un registro congelado

Cómo se corrige un registro congelado: con una segunda pantalla de captura que le apunta. Es de `kept-records.md`, donde
una pantalla declara `keeping`; un registro que llega a un valor de `freeze` ya no se edita, ni se reabre, ni se borra.

## Una pantalla para corregir

Un registro congelado se corrige agregando otro que le apunta. Es una pantalla de captura normal con una `relation` hacia
la primera:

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

Con ella, una nota congelada lista junto a sí sus correcciones y ofrece «Agregar corrección» a quien puede crear ahí. No
hay nada más que escribir: toda pantalla de captura con una `relation` hacia la nota sale así, con las columnas de su
`list`. La IA agrega una con su herramienta `capture`, como cualquier registro, y así responde a un rechazo
`record_frozen`, nunca insistiendo. Un registro al que apunta uno congelado o retirado tampoco se borra (regla
`record_kept_reference`).

Las dos pantallas piden sus permisos y su entrada de menú como cualquier otra (`permissions.md`, `capture-screen.md`).
