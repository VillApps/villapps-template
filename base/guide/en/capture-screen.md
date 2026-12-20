# Add a capture screen and its menu entry

"Add a screen to capture visits." Two files: the screen, and one entry in the main menu.

## 1. The screen

A capture screen is a folder `app/screens/<name>/` with a `screen.json`: its table, its fields (form order) and its
list. The base draws the list and the form to create and edit from this file; there is no code to write.

```json file=app/screens/visits/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.visits",
  "title": { "en": "Visits", "es": "Visitas" },
  "description": { "en": "Each visit to a place, with its cost.", "es": "Cada visita a un lugar, con su costo." },
  "table": "visits",
  "fields": [
    { "name": "place", "label": { "en": "Place", "es": "Lugar" }, "type": "text", "required": true, "max": 200 },
    { "name": "visited_on", "label": { "en": "Date", "es": "Fecha" }, "type": "date", "required": true },
    { "name": "cost", "label": { "en": "Cost", "es": "Costo" }, "type": "decimal", "decimals": 2, "min": 0 },
    { "name": "follow_up", "label": { "en": "Follow up", "es": "Dar seguimiento" }, "type": "boolean", "default": false },
    { "name": "task", "label": { "en": "Task", "es": "Tarea" }, "type": "relation", "relation": { "screen": "app.tasks", "display": ["title"] } }
  ],
  "list": {
    "columns": ["visited_on", "place", "cost", "follow_up"],
    "order": { "column": "visited_on", "dir": "desc" },
    "search": ["place"],
    "totals": ["cost"]
  },
  "suggested_grants": [
    {
      "group": "ai",
      "atom": "screen:app.visits",
      "effect": "grant",
      "note": { "en": "Lets your AI read and capture visits.", "es": "Deja que tu IA lea y capture visitas." }
    }
  ]
}
```

- `table` is a new table: the engine creates it. A table belongs to one screen; never point a second screen at a
  table another screen owns (rule `table_owned_by_other_screen`).
- `list.totals` sums integer or decimal fields over every row that matches the search and filters, not only the page.
- `list.filter` (optional) is a fixed filter always applied to the list (`reference/common.md`, `filter`).
- `allows` (optional) narrows which writing actions the screen offers at all: `["create", "edit"]` takes delete away
  for everyone.
- Detail panels, joined columns, what is pending, capture sequences, a panel of your own and the rest: `screen-pieces.md`.
- `suggested_grants` only **suggests**: the engine shows it to the person, who decides (`permissions.md`). If the
  person granted the whole app to the AI, the new screen is already covered.

## 2. Its menu entry

Add one entry to `entries` in `app/menus/main.json`:

```json fragment=menu-entry
{ "label": { "en": "Visits", "es": "Visitas" }, "icon": "calendar", "screen": "app.visits" }
```

Or group several screens under one entry (one level):

```json fragment=menu-entry
{
  "label": { "en": "Field work", "es": "Trabajo de campo" },
  "icon": "folder",
  "items": [
    { "label": { "en": "Visits", "es": "Visitas" }, "screen": "app.visits" },
    { "label": { "en": "Tasks", "es": "Tareas" }, "screen": "app.tasks" }
  ]
}
```

Icons are a fixed set (`reference/menu.md`). Menus are never granted: an entry shows only when the AI may view its
screen, so an entry for a screen the person has not shared with the AI stays hidden until they do.

The person can reduce the menu to a bar of icons with the button at its top (the choice is kept per app; on a narrow window and inside
the phone the menu stays as it is). An entry with no `icon` then shows its initials, so give each entry an icon.

To fill a screen from an Excel or CSV file, declare a load (`load.md`).

Save both files: the screen and its menu entry appear in the open app without restarting. A screen that should not be
in the menu can say `"hidden": true` and is still reachable by its id.

## 3. Confirm with face, fingerprint or the phone's lock (optional)

"Nobody deletes an order with someone else's phone." Add `biometrics` to the capture screen with the writes that ask
for confirmation: `create`, `edit`, `delete`.

```json fragment=biometrics
{ "confirm": ["delete"] }
```

- On a phone, the person confirms with their face, fingerprint or the phone's lock before those writes of the screen.
  Without confirming, or on a phone without a lock, nothing is written.
- The phone does the confirming and nothing about it is kept; other ways into the app do not change.

## More

- `capture-screen-notices.md` — telling people when a record is created, edited or deleted, reminders before a date,
  and a notice when a record starts waiting (`notices`).
