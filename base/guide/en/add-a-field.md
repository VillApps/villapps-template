# Add a field

"Add to the tasks a 'risk' field with three values." One file: the screen that owns the table,
`app/screens/<screen>/screen.json`. Add the field to `fields` (form order) and, to see it in the list, its name to
`list.columns`. Here is the whole file after the change; the new parts are the `risk` field and the `"risk"` column:

```json file=app/screens/tasks/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.tasks",
  "title": { "en": "Tasks", "es": "Tareas" },
  "table": "tasks",
  "fields": [
    { "name": "title", "label": { "en": "Title", "es": "Título" }, "type": "text", "required": true, "max": 120 },
    { "name": "status", "label": { "en": "Status", "es": "Estado" }, "type": "choice", "options": ["open", "done"], "default": "open" },
    { "name": "risk", "label": { "en": "Risk", "es": "Riesgo" }, "type": "choice", "options": ["low", "medium", "high"] }
  ],
  "list": {
    "columns": ["id", "title", "status", "risk"],
    "order": { "column": "id", "dir": "desc" },
    "search": ["title"]
  }
}
```

Save it. The engine adds the column to the table, the records keep their data (the new field is empty in them) and the
app the person has open shows the field in the form and the column in the list, without restarting.

- The options of a `choice` are the stored values and are shown as they are: write them in the person's language
  (`["bajo", "medio", "alto"]` for a person who speaks Spanish).
- To show the value as a colour, see `own-view.md` (a board of your own) or `own-field-type.md` (a cell of your own
  in every list).
- `required` and `default` apply to records written from now on; existing records are not touched. A `default` must
  itself pass the field's rules.
- While the person denies a field to you (the field, its screen or the app), you cannot set, change or remove its
  `default`: the screen keeps its previous version (rule `default_on_denied_field`) until the person lifts the deny.
- A list has at most 8 columns; `id`, `created_at`, `updated_at`, `created_by` and `updated_by` are columns the engine
  adds to every table and can be listed too, but no field may use those names.

## Which type to use

| For… | Type | Its own rules |
|---|---|---|
| words, names, notes | `text` | `max`, `pattern` |
| one value of a short fixed list | `choice` | `options`, `default` |
| a count | `integer` | `min`, `max` |
| an amount with decimals that is not money | `decimal` | `decimals`, `min`, `max` |
| money | `currency` | `min`, `max`; the symbol is the app's |
| a day; a day that expires | `date` | `expires` |
| a day and an hour | `datetime` | |
| yes or no | `boolean` | `default` |
| one record, or several, of another screen | `relation`, `multi_relation` | `relation` |
| a barcode or QR | `code` | `formats` |
| the number of a tag that is tapped | `nfc` | `lock` (phone) |
| a web address | `link` | |
| a place | `location` | |
| pictures | `photo` | `max_mb`, `max_count` |
| one document or picture | `file` | |
| a recording | `video`, `audio` | `max_mb`, `max_seconds` |
| a 3D scan | `scan` | `mode`, `max_mb` |
| what a phone's sensor measures | `reading` | `measure` |
| what a device on this computer sends | `bluetooth`, `serial` | the device and its format |

The last six rows are in `files-and-devices.md`. A value that only looks different is a field type of your own on one of
these (`own-field-type.md`).

## The nine common field types

Each block is one entry of `fields`. Only the rules that apply to a type are accepted (the engine rejects the others
and says which).

```json fragment=field
{ "name": "notes", "label": { "en": "Notes", "es": "Notas" }, "type": "text", "max": 2000 }
```

```json fragment=field
{ "name": "code", "label": { "en": "Code", "es": "Clave" }, "type": "text", "pattern": "^[A-Z]{3}-[0-9]{3}$" }
```

```json fragment=field
{ "name": "size", "label": { "en": "Size", "es": "Talla" }, "type": "choice", "options": ["S", "M", "L"], "default": "M" }
```

```json fragment=field
{ "name": "people", "label": { "en": "People", "es": "Personas" }, "type": "integer", "min": 1, "max": 50 }
```

```json fragment=field
{ "name": "amount", "label": { "en": "Amount", "es": "Monto" }, "type": "decimal", "decimals": 2, "min": 0 }
```

```json fragment=field
{ "name": "due", "label": { "en": "Due date", "es": "Para cuándo" }, "type": "date" }
```

```json fragment=field
{ "name": "remind_at", "label": { "en": "Remind at", "es": "Recordar a las" }, "type": "datetime" }
```

```json fragment=field
{ "name": "urgent", "label": { "en": "Urgent", "es": "Urgente" }, "type": "boolean", "default": false }
```

```json fragment=field
{ "name": "project", "label": { "en": "Project", "es": "Proyecto" }, "type": "relation", "relation": { "screen": "app.projects", "display": ["name"] } }
```

```json fragment=field
{ "name": "tags", "label": { "en": "Tags", "es": "Etiquetas" }, "type": "multi_relation", "relation": { "screen": "app.tags", "display": ["name"] } }
```

- A decimal with more digits than `decimals` is rejected, never rounded.
- A `relation` points to another capture screen; `display` names 1 to 3 of its fields shown as the label.
- Every property of a field, with its rule: `reference/screen.md`.

## When it does not show up

Run `npm run check`. A file the engine cannot accept does not take the app down: the app keeps the last valid version
of that file and says the file, the field and the rule, in the app and in `npm run check` (`check-your-work.md`). If
the field shows as **withheld**, the person keeps it from the AI, and so from the page (`permissions.md`).

Changing the type of a field to a narrower one is refused (rule `type_change_narrows`): add a new field instead.
Removing or renaming a field that holds data: `data-loss.md`.

## More

- `add-a-field-special.md` — money (`currency`), codes (`code`, `nfc`), web addresses (`link`), places (`location`) and
  days that expire (`expires`), with their rules.
