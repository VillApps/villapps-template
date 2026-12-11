# Start here

You are working in a VillApps app: an open template (`base/`) plus the app itself (`app/`), running on the VillApps
engine, a separate program that stores the data, checks every write and enforces the permissions. The person who asks
you for changes owns this machine and the app; they may not be a programmer, so answer in plain words, in their
language.

## Said up front

- **This is an open template on a closed engine.** The template (`base/` and the root) is open, under the Apache
  License 2.0; the engine is closed and free of charge, with its own license of use. `app/` belongs to the person.
- **The code of the template was written by an AI and no outside party has audited it.**
- **Running a repository from someone the person does not know is running that someone's code.** Read it first.
- **With nothing connected, the engine sends out only its update check** (its version and the type of computer)
  **and, when there is a new version, the download of that version** from the same server.
- This guide assumes no particular AI and no particular country.

The whole of it, with what leaves the machine and what the license covers, is in `what-this-is.md`.

## The four rules

1. **Work only in `app/`.** A request is one or two files there: a field is a few lines in a `screen.json`, a new
   screen is a folder. Every part of the app is a file in its place and is found by being there: there is no index,
   list or registry to edit.
2. **Never edit `base/`, the files at the root of the repository or the engine.** They arrive with updates of the base
   and an edit there is lost or conflicts (`do-not-touch.md`).
3. **Do not restart anything.** The app the person has open picks up every file you save: a new field, column, screen
   or menu entry appears by itself, and so does a saved `View.tsx`.
4. **Check your own work** before you say it is done (`check-your-work.md`).

## The three commands

```sh
npm run check             # the engine checks every atom file; TypeScript checks the code
npm test -- <piece>       # the short tests of one piece, e.g. npm test -- app/screens/risk_board
npm run dev               # starts the app (only if it is not running already)
```

`npm run example` starts the example app of the base (`base/example/`) with example data, to see a working model.

## Which page answers which request

| The person asks… | Read |
|---|---|
| **every conversation, first**: pick the project up, note what was done and what follows; "what is the state of my project" | `pick-up.md` |
| "note a batch", areas, processes, parts, "draw the diagram of a process" | `blueprint.md` |
| "add a field / a column / a value to …" | `add-a-field.md` |
| "add a screen to capture …" and its menu entry | `capture-screen.md` |
| "attach photos, files, video, audio", "read a scale or a sensor" | `files-and-devices.md` |
| "each … with its …", "what is waiting or late", "capture many in a row", "as a tree", "what is close" | `screen-pieces.md` |
| a home page, the company's logo and colours, how a form is arranged | `home-and-brand.md` |
| "put it in production", or your changes do not show | `production.md` |
| "fill it in and I check it", "I take the photo, you ask me for it", "ask Ana for …", "take me to …", "what do I have on screen", "what did you do", "undo that" | `with-the-person.md` |
| "show me … as a board / a summary / in colours" | `own-view.md` |
| "a button, a chip, a form in steps, a long list, an empty screen" | `ready-pieces.md` |
| "make this screen look right", before writing any `View.tsx` or CSS | `good-practices.md` |
| "show me figures / a chart / a report of …" | `reports.md` |
| "a chart type the base does not bring" | `own-chart.md` |
| "put this Excel / CSV in the app", "load this file every week" | `load.md` |
| "read our other database / system, live" | `source.md` |
| "take it out to Excel / CSV / PDF", "print it" | `export.md` |
| "use this library" (a library the base does not bring) | `own-library.md` |
| "a field that looks or is edited differently" | `own-field-type.md` |
| "let the AI look up / summarise …" | `ai-tool.md` |
| "let the AI resolve a step: decide, classify, write, extract, summarise, validate …" | `ai-step.md` |
| "do something only code can do: change many records by a rule, a calculation, a long loop, call another service on the internet, something every hour or every day, something each time a record is saved", a button on a list | `function.md` |
| "a form someone fills without an account, a contact form for a site, a notice from another service (a webhook)" | `entry.md` |
| texts, translations, other languages, right to left | `texts.md` |
| "I want to see where my people are", "keep each delivery person's route" | `tracking.md` |
| "once closed nobody may change it", "nothing here may be deleted", "who read or printed it" | `kept-records.md` |
| removing or renaming something that holds data | `data-loss.md` |
| "my account", "my servers", "open this .villa", "my backups", what only the owner does | `operate-villapps.md` |
| what the AI or the page may see and do | `permissions.md` |
| other people, groups, who may see which records | `people.md` |
| "let others use the app on the local network or the internet" | `publish.md` |
| "sell this app to businesses with a license" | `licensed-system.md` |
| "add something to a system that was bought" | `own-layer.md` |
| "update the template" | `update-the-base.md` |
| something looks different on another computer | `webviews.md` |
| what is open and what is not, who wrote the code, what leaves the machine, which license covers what | `what-this-is.md` |
| how the pieces fit | `architecture.md` |
| every property of every file, with its rule | `reference/index.md` |

## A bare copy of the template

If `app/` holds only `package.json`, there is no app yet (`npm run dev` and `npm run check` say so). An app starts
with its card and its main menu; add the first screen with `capture-screen.md`.

```json file=app/app.json
{
  "$schema": "../base/schemas/app.schema.json",
  "kind": "app",
  "id": "my_app",
  "title": { "en": "My app", "es": "Mi app" },
  "language": "en",
  "api_version": "1.0",
  "home": "app.tasks"
}
```

The `id` in `app/app.json` is the app's identity: do not change it by hand: the engine refuses the app and asks to put it back. The person changes it in «App details», which renames everything VillApps keeps of the app. Afterwards, connect the AI again with the new id; if the app was shared, invite people again and link phones again.

```json file=app/menus/main.json
{
  "$schema": "../../base/schemas/menu.schema.json",
  "kind": "menu",
  "id": "app.main",
  "entries": [
    { "label": { "en": "Tasks", "es": "Tareas" }, "icon": "table", "screen": "app.tasks" }
  ]
}
```

- Every atom id is `app.<name>`, and `<name>` is the file or folder name (`app/screens/tasks/` is `app.tasks`).
  Names are lower-case letters, digits and underscores.
- `"$schema"` is optional: it points an editor at the rules in `base/schemas/` so it can check the file as you type.
- Notes about this particular app for AIs (its purpose, its conventions) go in `app/AGENTS.md`, which is the app's.
