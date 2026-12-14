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

**Every conversation, first: `pick-up.md`**, whatever the request. Then read `map.md`: it lists what the person may ask
and the page that answers each request. The same map is in `AGENTS.md` at the root and is the index of the engine's
`guide` tool, all three generated from one source (`map.json`), so it is the one place to look a request up.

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
