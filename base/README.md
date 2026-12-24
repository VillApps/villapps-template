# VillApps — the base template

This file lives in `base/` and arrives with the base. The files at the root of the repository, its `README.md` included, belong to the base and arrive with its updates; each app describes itself inside `app/` (`app/README.md`).

The open VillApps template (TypeScript, Vite and React): the repository that each person's AI reads, changes and runs on the engine. The template is open, under the Apache License 2.0; the engine is a separate program, closed and free of charge, with its own license of use. The code of the template was written by an AI and no outside party has audited it. What that means, what leaves the machine and what the license covers are in `base/guide/en/what-this-is.md` (Spanish: `base/guide/es/what-this-is.md`).

## What is here

- `base/` — the base, ours; it arrives through git and is not edited: `public/` (the only thing `app/` imports, as `@villapps/base`), `sdk/` (the client of the engine's local API, generated from `openapi.yaml`; it includes the queries and the stream of changes), `ui/` (the shell, generic capture, own views, reports with their 21 chart types, the activity view and everything about permissions), `field-types/` (the field types), `schemas/` (a copy of the schemas of the contract), `bin/` (the start-up commands), `guide/`, `example/` (the example app, with its example data).
- `app/` — the app, each person's own: declarations (`app.json`, `screens/`, `menus/`, `queries/`, `tools/`, `loads/`, `sources/`…), own views and own field types. In a bare copy of the template it only holds `package.json`: the base never puts anything else there, so bringing the base (`git pull --no-rebase --no-edit base main`) does not conflict. The example lives in `base/example/`, not in `app/`.

An own screen is a folder with its `View.tsx` next to the `screen.json`; it reads with `useQuery('app.<query>', { parameters })` and keeps itself up to date: the engine says which tables changed and only what those tables reach is read again.

**Reports.** A report is an own screen with a `report.ts` (`defineReport`) instead of a `View.tsx`: indicators (one figure that sums up a column, with aggregate, filter, format and tone) and charts of 21 types (`bar`, `horizontal_bar`, `line`, `area`, `pie`, `donut`, `combo`, `scatter`, `radar`, `gauge`, `heatmap`, `funnel`, `gantt`, `treemap`, `sankey`, `calendar`, `waterfall`, `pareto`, `goal`, `histogram`, `box`), each piece on a `query` atom. They are drawn in SVG by hand, with no library; what each type computes are pure functions (`ui/src/reports/shapes.ts`). A denied query leaves its pieces "reserved", never at zero. An own chart type is `app/charts/<type>/Chart.tsx`, declared as `type: "app.<type>"`, and is found by being there. Guide: `base/guide/<language>/reports.md` and `own-chart.md`.

Every app gets the **Activity** view from the base (a link apart from the app's menu, at the bottom of the sidebar): it reads the engine's log of writes, the most recent first, with who (the person or the AI by its name), through where, when, the action, the screen and the record; it loads by pages, filters by who and by screen, and updates by itself when the engine announces a write. Nothing is declared in `app/`. A tool for the AI is an atom `app/tools/<name>.json` that runs a query; the example brings `app.notes_summary`.

**Records that are not altered.** A capture screen with `keeping` freezes, retires, retains and notes (contract `base/sdk/keeping.yaml`); the app's database enforces it. The page shows it (`ui/src/keeping/`): a frozen record comes with its form locked and the reason (`FrozenNotice`), with the corrections that point at it and "Add correction" (`Corrections`, which asks for them by the id they point at); where the screen retires, the button says "Retire"; a screen that notes prints brings "Print", which prints what `POST …/prints` returns (`usePrintRecords`) through the app's window (`__VILLAPPS_WINDOW__`, which asks for the permission to export) or, in another browser, with `window.print()`; if it was not printed, it says why. The Activity view says "Retired"; reads, prints, purges and what the engine notes of its own log do not reach the page: they show in the engine's "Kept records" screen. Guide: `base/guide/<language>/kept-records.md`.

**Data that comes in and goes out.** Exporting a list or a report (the engine writes CSV and XLSX; the window, PDF and print; the page, the PNG of a chart) asks for a permission apart from seeing, `action:<screen>.export`, and the AI never exports. A load of Excel or CSV is `app/loads/<name>/load.json` on a capture screen: it is tried without writing and the person confirms it on the engine's screen; the base brings the **Loads** view (in the sidebar, if the app has any). An external database is `app/sources/<name>/source.json`: the owner connects it on the engine's screen and a query reads it live with `source`. Guide: `base/guide/<language>/export.md`, `load.md` and `source.md`.

**Permissions and changes to confirm.** The permissions are the person's and the engine enforces them, not the template; the page acts with the AI's and never with more. What the person denies the AI does not reach the page: a denied action is not offered, a field the engine does not send is shown as **reserved** (with its title, never as empty) with a button that asks the engine to open its **full record** screen, and a reserved column of a list is named the same way. A `403 permission_denied` is shown with the atom it names (`EngineErrorNotice`), in own views too. The sidebar brings the **Permissions** entry, which asks the engine to open its permissions screen. When the AI removes from a file a field or a screen that holds data, the engine keeps a copy, leaves it to be confirmed, and the shell says so in words ("this change deletes 40 values; I already kept a copy") with a button that opens the engine's confirmation screen; the notice goes away by itself when the change is confirmed, rejected, or the field returns to the file. The page never grants, confirms or rejects: it only asks to open the engine's screens (`useOpenPanel`, `PanelButton`); reading what is granted and what is pending is `useGrants` and `usePendingChanges`.

**People, groups and sharing.** The owner of the machine can add people to an app, each in a group (`owner`, `ai` and `admins` are reserved; the owner or an administrator creates the others), and share it over the local network or the internet, and each guest can also come in from their phone. The engine enforces it: a guest's page never does more than the AI's, the rules per record travel with the group's permissions and the database applies them, and only the person handles invitations. The page knows who uses it with `client.me(app)` (types `Me`, `PersonRef`, `ClientRef`), asks to open the engine's `account`, `people` and `sharing` screens, and the Activity view says person, group, door and AI client. The API of this is in `base/sdk/people.yaml` (referenced from `openapi.yaml`), with `base/schemas/row-rule.schema.json` and `invitation.schema.json`. Guests see a packaged copy of the page that the engine keeps: `npm run publish` (`base/bin/publish.mjs`). Guide: `base/guide/<language>/people.md` and `publish.md`.

**The AI with the person, undo and production.** If the engine offers it (`capabilities`: `ai-with-person`, `undo`, `production`), the window opens a stream of orders (`ui/src/ai-person/`): the AI can take the person to a screen, a filtered list or a record —never on top of an open form— and ask what they have in front of them, which is answered only with what the page drew and without what own views show. What the AI proposes is announced, is reviewed in its form, filled in and marked, and is saved only when the person saves. The Activity view groups what the AI did by call; "Undo", going back to building, and everything the AI asks for are decided on the engine's screens (`openPanel` with `undo` and `production`): the page has nothing to confirm them with. The mode is told at the foot of the menu, with a notice if there are files that differ from the snapshot.

**The menu in icons.** A button at the top of the menu reduces it to a bar of icons (name as a tooltip, counters in sight, groups apart by a line, initials for an entry without an icon) and brings it back; the choice is kept per app in the page's `localStorage` (`ui/src/shell/menuCollapsed.ts`); in the window of another person's app, whose storage does not last, the engine of that computer keeps it too (capability `window-menu`). A narrow window and the phone keep the menu as it was.

**Live capture.** With the `live-capture` capability, the page asks what the AI requests from whoever is using it (`ui/src/live/`, over the network too): every 4 s and only while it is in front, and without stopping while it holds something taken. "Accept" takes it —never with a form open—, opens the record with the field marked, and saving reports it done with the `VillApps-Live-Request` header; cancelling, leaving, opening another form or closing the page lets go of it. If on saving it was no longer open, the save is repeated once without the header and the page says so: what was captured is saved as the person's. If the record was frozen, it is not saved: the page says why and what was captured stays in view, read-only, until it is closed. A reading and a scan are a phone's.

**On the phone.** The page is built twice: `vite.config.ts` (the window's, in `dist/`) and `vite.embed.config.ts` (the embedded one, in `dist/embed/`: `embed.js`, a single module, and `embed.css`). The embedded one (`ui/src/embed.tsx`) exports `mount(container, host)` and mounts a single own screen, report or panel inside an isolated web view, with no network: everything it asks for goes out through `host.send` (`ui/src/embed/host.ts`, with the capabilities it is left with), whoever hosts it provides the session and there is no stream of changes (`EngineProvider changes="manual"`, `refresh()`). Guide: `base/guide/<language>/own-view-phone.md` and `publish.md`.

**Right to left.** The language of the interface sets `lang` and `dir` on the document (`ui/src/i18n/direction.ts`). The styles of the base are written with logical properties (`margin-inline-start`, `text-align: start`); a test (`ui/src/styles.test.ts`) rejects left and right ones outside its list. Codes, paths, emails and numbers are isolated, and charts stay left to right.

## Commands

```sh
npm install
npm run dev          # Vite + villapps-engine dev (the person approves the app the first time)
npm run example      # the same with the example (base/example) and its example data
npm run check        # villapps-engine check + TypeScript types (with -- --example, the example)
npm test -- <piece>  # short tests with a fake engine, e.g. npm test -- capture
npm run build        # vite build: the page (dist/) and the embedded one for the phone (dist/embed/)
npm run generate:sdk # regenerates base/sdk/schema.d.ts from base/sdk/openapi.yaml
npm run guide        # regenerates the reference of the guide (base/guide/<language>/reference/) from base/schemas
npm run publish      # packages the page and asks the (running) engine to take it, for the guests
npm run manifest     # rewrites the fingerprints of base/ in base/manifest.json (after any change in base/)
```

## The guide for AIs

`base/guide/` in English (`en/`) and Spanish (`es/`), with the same pages and the same code in both (a test requires
it): recipes by task and an architecture page written by hand, and the reference of each kind of atom generated from
`base/schemas/` with `npm run guide`. It starts at `start.md`, and `what-this-is.md` says up front what is open and
what is not, who wrote the code, what leaves the machine and what the license covers. It assumes no particular AI and
no particular country. `base/guide/guide.test.ts` checks that the reference is up to date, that every atom and
fragment of the recipes passes its schema, and that all the files of the recipes together make an app that passes the
types and is packaged. In a code block, `file=app/…` says which file it is and
`fragment=field|menu-entry|list|messages|notices` which part; a `json`, `tsx`, `ts`, `sql` or `css` block without
one of the two makes the test fail. The engine serves these pages to the connected AI with its `guide` tool (one
topic per file, up to two folders down).

`dev` and `check` run the app in `app/` if it has an `app/app.json`; in a bare copy they say so and offer `npm run example`. The tests see the app in `app/` or, without one, the example.

## The engine

The engine is not in this repository: it is a separate program, closed and free of charge, installed with its own installer and under its own license of use. Running it on one machine, without adding people or sharing, needs no account.

Its program is looked for in `VILLAPPS_ENGINE`, then in the user's engine folder (`bin/`), then on the `PATH`, and last where its installer leaves it (`current/bin/` of the engine's programs folder on each system). If it is not there, the command stops and says where to download it.
`VILLAPPS_ENGINE_HOME` changes the engine's data folder (the tests use a temporary one).

## License, trademarks, contributing and security

The template is under the Apache License 2.0: the text is in [`LICENSE`](../LICENSE) and the copyright holder in [`NOTICE`](../NOTICE), both at the root of the repository.

- [Trademark policy](TRADEMARKS.md): what you can and cannot do with the VillApps names and logo.
- [Contributing](CONTRIBUTING.md): how a contribution travels, and the contribution agreement it needs.
- [Security policy](SECURITY.md): how to report a vulnerability in private.
