# Add to a system that was bought

When the app is an **instance of a system** somebody else made, its files are a published version, read-only: there is
no `app/` to edit. What the client adds goes in the instance's **own layer**: a folder apart, which the owner chooses and
approves. Today the engine offers that option, on its screen, only for a system with a license
(`licensed-system.md`); for one without a license the owner has no way to do it. Neither an AI nor the app's page chooses, changes or removes that folder; an AI
only writes the files inside it. The registry of the instance is the system plus the own layer.

## Where things go

In the approved folder there is a folder `own/`, laid out like `app/`, and the ids are `own.<name>`:

```text
own/screens/extra_notes/screen.json    own.extra_notes
own/queries/notes_of_day.json          own.notes_of_day
own/tools/notes_of_day.json            own.notes_of_day
own/functions/tidy/function.json       own.tidy
own/menus/extra.json                   own.extra
```

```text
{
  "kind": "screen",
  "id": "own.extra_notes",
  "title": { "en": "Extra notes", "es": "Notas extra" },
  "table": "extra_notes",
  "fields": [{ "name": "note", "label": { "en": "Note", "es": "Nota" }, "type": "text", "required": true }],
  "list": { "columns": ["note"] }
}
```

The engine reads what is saved there by itself, as with any app, and each own screen that was granted appears at the end
of the app's menu, without a menu of its own (`own/menus/` is for labels, icons and groups). Every class of atom works
but the app card, entries, loads and external sources, and a screen's `view` is `capture`: the page is the system's, so there is no code for the page here, and no
`panel` either. Its fields are the usual ones: files, photos, currency, codes, places and devices too. Permissions are granted to
own atoms like to any other (`permissions.md`): nothing is granted by putting a file there.

## What is refused

The app keeps running with the last valid version, and `status` says the file and the rule:

| Rule | What it refuses |
|---|---|
| `layer_locked_atom` | an atom whose id, alias or table belongs to the system, an atom file under `app/` or `base/` of the own folder, or an own entry, load or source |
| `layer_app_card` | an `app.json` |
| `layer_license_key` | a key `license` at the top of an atom file or of a loose JSON in `own/` |
| `layer_custom_view` | a screen with `"view": "custom"` or with a `panel` |

Do not look for a way around these: redefining what the system brings is for whoever makes it. Tell the person what the
system does not let you change, and propose what can be added beside it.

## With a license

If the system has a license (`licensed-system.md`), a plan never leaves out own atoms, but once the license
expires the own layer is read-only like the rest, and whoever has no seat does not save there either. Nothing in the own
layer lifts it, and an AI never activates a license nor gives seats: the owner does, on the engine's screens.

If `own/` is missing, the last valid versions stay: to remove everything, empty `own/`. The owner can remove the folder: its files stay on disk, and what holds data waits for the person
(`data-loss.md`).
