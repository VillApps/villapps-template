# How the pieces fit

```text
the engine (villapps-engine, a separate program; not in this repository)
  ├─ PostgreSQL inside it: the person's data
  ├─ reads the atom files of app/ and base/, checks them, keeps the last valid version of each
  ├─ enforces every permission, on every path
  ├─ its own screens: approve the app, permissions, changes to confirm, full record,
  │   account, people and groups, sharing, loads, sources, entries from the internet
  ├─ serves the published page to guests on the local network
  ├─ a local API (/v1) for the page, and a connector for AIs (tools: atoms, read, capture, guide, loads, sources and yours)
  └─ the desktop window, with the system's web view, showing the page

this repository
  ├─ base/            the template, ours; arrives with git pull base …; never edited in an app
  │   ├─ public/      the only thing app/ imports, as @villapps/base
  │   ├─ ui/          the shell: menu, capture screens, reports and their 21 chart types, export, notices, the Loads and Activity views, permissions
  │   ├─ field-types/ the base field types (type.json, Editor.tsx, Cell.tsx, messages.json)
  │   ├─ sdk/         the client of the engine's local API, generated from its contract
  │   ├─ schemas/     the rules of every atom file (a copy of the engine's contract)
  │   ├─ guide/       this guide
  │   ├─ example/     a small working app, as a model
  │   ├─ bin/         npm run dev, check, example, publish
  │   └─ manifest.json  the fingerprint of every file of base/
  └─ app/             the app, the person's
      ├─ app.json, package.json, AGENTS.md
      ├─ screens/<name>/screen.json (+ View.tsx, report.ts or Panel.tsx, and its own files)
      ├─ brand/ (the logo)
      ├─ queries/<name>.json (+ <name>.sql)
      ├─ menus/main.json
      ├─ tools/<name>.json
      ├─ ai-steps/<name>.json
      ├─ functions/<name>/ (function.json, main.js)
      ├─ loads/<name>/load.json
      ├─ sources/<name>/source.json
      ├─ data/ (the files a load reads)
      ├─ entries/<name>.json
      ├─ field-types/<name>/ (type.json, Editor.tsx, Cell.tsx, messages.json)
      ├─ charts/<name>/Chart.tsx
      └─ messages/<language>.json
```

## The ideas behind it

- **Everything is an atom file in its place.** A screen, query, menu, tool, load, source or field type is a file (or a small
  folder) whose name is its id. The engine finds atoms by their place; the base finds views, reports, chart types, field types
  and texts by their place. Nothing is registered by hand, so a change is one or two files.
- **The engine checks and stores; the base draws.** The rules of every file live in the schemas and are enforced by
  the engine, on every write path. The base never repeats a rule in code: a value the engine rejects comes back with
  its field and rule, and the form shows it next to the field.
- **A broken piece stays in its place.** A bad atom file keeps its last valid version. A view or a field-type
  component that throws shows its error where it would have been drawn; the rest of the app works.
- **Live, without restarting.** When files or data change, the engine sends the page a change event naming the tables
  and atoms that changed; the shell reads the atoms again and each `useQuery` reads again only if it reads one of
  those tables. The development server reloads code you save.
- **Groups.** The person who owns the machine (`owner`) can do everything, only from the engine's screens. Every AI,
  and the page the AI writes, is the group `ai`: it gets what the person granted, never more (`permissions.md`).
  People the owner adds belong to `admins` or to a group the owner created, and their page never does more than the
  AI's (`people.md`).
- **Two folders that never overlap.** `base/` is updated by pulling; `app/` is never touched by an update
  (`update-the-base.md`).

## Where to look in the code

- What `app/` may import: `base/public/index.ts`.
- The rules of each file: `base/schemas/*.schema.json`, or their generated reference in `reference/`.
- A complete small app: `base/example/app/` (a capture screen, a query, an own view and its test, a report with a chart type of its own, a tool, a load, texts).
- The local API of the engine: `base/sdk/openapi.yaml`, with the routes for people, groups, sharing (local network and
  internet) and the published page in `base/sdk/people.yaml`, server mode in `base/sdk/server.yaml`, AI steps in
  `base/sdk/ai-steps.yaml`, actions with code in `base/sdk/functions.yaml`, exporting in
  `base/sdk/exports.yaml`, loads in `base/sdk/loads.yaml`, sources in `base/sdk/sources.yaml` and entries from the internet in
  `base/sdk/entries.yaml`.
