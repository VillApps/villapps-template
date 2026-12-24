# Reference: the function atom

Generated from `base/schemas/function.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Function atom, an action with code (app/functions/<name>/function.json)

Added within v1 (capability functions). An action with code: one JavaScript module, main.js in the same folder (UTF-8, at most definition_max_bytes of app/limits.json, 1 MiB when absent, one module without import), that the engine runs in a separate process with no access of its own. This file declares how the action is started (triggers) and what it asks for (asks); it never grants anything. The engine shows the owner, on an engine screen, what it derives from these asks, apart from the texts the AI wrote (title, description, button labels, key labels), and the action runs only once the owner approved its exact fingerprint (functions.yaml): any change to this file, to main.js, to the text of a query in asks.queries or to the file of an atom in asks.calls, or a rename, sends it back to pending approval. Neither the AI nor the app page can approve it. The fingerprint does not cover the data files of asks.files nor the fields of a screen: the owner approves the whole screen. Reference function:<id>; in the engine's interface it is called an action with code.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `function`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`). Former ids. A renamed action is a new action for the owner's approval: it goes back to pending approval.
- `title` (required): `localizedTitle` (see `reference/common`). What the action does, for the person. Written by the AI: the approval screen shows it apart from what the engine derives.
- `description` (optional): `localizedDescription` (see `reference/common`). Longer explanation for the person. Written by the AI, shown apart from what the engine derives.
- `timeout` (optional): integer, from 1 to 9223372036. Time limit of one run, in seconds. A run someone starts (a button, an own view, the AI's tool, a saved change) defaults to 60 and is cut to 120 at most; a scheduled run (triggers.every) defaults to 600 and is cut to 3600 at most. These defaults and maxima apply without a profile. In app/limits.json action_timeout_seconds and scheduled_timeout_seconds can set the default and maximum for each kind of run. A shorter explicit timeout is respected.
- `input` (optional): `inputSchema` (below). The shape of the input as a bounded JSON Schema: only the keywords below. No $ref, pattern or format. Input that does not fit is refused before the process starts.
- `triggers` (optional): `triggers` (below).
- `asks` (optional): `asks` (below).
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Parts used above

### inputSchema

#### Properties

- `type` (optional): `inputType` (below) or list of `inputType` (below), from 1 to 7 items, no repeats.
- `properties` (optional): object, keys: pattern `^[A-Za-z_][A-Za-z0-9_]{0,62}$`, → `inputSchema` (below), at most 50.
- `required` (optional): list of text, at most 63 characters, at most 50 items, no repeats.
- `additionalProperties` (optional): true or false.
- `items` (optional): `inputSchema` (below).
- `enum` (optional): list of allowed, from 1 to 200 items.
- `const` (optional): allowed.
- `minimum` (optional): number.
- `maximum` (optional): number.
- `minLength` (optional): integer, at least 0.
- `maxLength` (optional): integer, at least 0.
- `minItems` (optional): integer, at least 0.
- `maxItems` (optional): integer, at least 0.
- `description` (optional): text, at most 1000 characters.

### inputType

one of `string`, `number`, `integer`, `boolean`, `array`, `object`, `null`.

### triggers

How the action starts. None of them: it only runs when called through the API (an own view, the AI's tool).

#### Properties

- `buttons` (optional): list of object. A button on the list of a screen. selection: none (no records), one or many (the chosen records the person can see).
  - `screen` (required): `atomId` (see `reference/common`). The capture screen whose list shows the button (engine check, rule unknown_reference).
  - `label` (required): `localizedLabel` (see `reference/common`). Text of the button. Written by the AI.
  - `selection` (required): one of `none`, `one`, `many`.
- `every` (optional): text, pattern `^[1-9][0-9]{0,5}[mhd]$`. Runs by itself every N minutes (m), hours (h) or days (d), with or without a window. At most 366 days (engine check, rule function_schedule_out_of_range).
- `every_in` (optional): one of `development`, `production`, `both`. Added within v1. Where the schedule of every runs by itself: development (while the app is in works), production (once its works are closed, and in every instance of a system) or both. Absent: both. It travels with the app. The button, the tool of the AI and the owner running it by hand work in both. A machine whose data/limits.json turns the schedules of the app off runs none.
- `on` (optional): list of object. Runs after a change of the data of a screen is saved: create, edit, delete or reload (the whole table changed, a load). One run per save, whoever wrote it, with what changed in ctx.event; what the action itself writes never triggers it again (functions.yaml, actions on a saved change).
  - `screen` (required): `atomId` (see `reference/common`). A capture screen of the app (engine check, rule unknown_reference).
  - `events` (required): list of one of `create`, `edit`, `delete`, `reload`, at least 1 items, no repeats.
- `entries` (optional): object. Added within v1. Runs when a person enters (opens a session from a computer over the local network or the internet, or from a phone: entered) or is refused entry once the engine knows who it is (refused). One run per entry, with who, their group, from which device, whether the device is new, the route and the time in ctx.event (functions.yaml, actions on an entry). The owner on their own machine or phone, the AI, test sessions and managing a server from outside never trigger it.
  - `events` (required): list of one of `entered`, `refused`, at least 1 items, no repeats.

### programPath

Path of a file inside its package, with / between folders. Any name a library uses, in any alphabet. Refused: absolute paths, . and .., empty pieces, \, :, control characters and those that reorder text. text, pattern `^[^/\\:\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]+(/[^/\\:\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]+)*$`.

### program

Self-contained package in programs/<name>/ in the action layer. files pins the SHA-256 of every authorized file, including the executable, its dependencies and main.js (Node) or main.py (Python). Only these files reach the program. Links are refused. Input and output use JSON over standard streams. It writes only in the private output folder of the run (VILLAPPS_OUTPUT), from which the action attaches files. No network unless it declares network, no inherited environment and no other processes. Requires isolation and explicit owner approval.

#### Properties

- `runtime` (required): one of `node`, `python`, `native`.
- `executable` (required): `programPath` (below).
- `files` (required): object, keys: `programPath` (below), → text, pattern `^[a-f0-9]{64}$`, at least 1.
- `network` (optional): true or false. Lets the program connect on its own to the host:port entries of asks.hosts, and only to those, through the proxy it receives in HTTP_PROXY, HTTPS_PROXY and ALL_PROXY. The owner approves it with the action; changing it requires a new approval.

### asks

What the action asks for. The owner approves it as a whole; a run gets what its caller may do cut to this (or, when nobody calls it, the group the owner chose when approving, cut to this). Each reference is an engine check (rule unknown_reference): the queries exist, the screens exist and allow those actions, the called atoms exist.

#### Properties

- `programs` (optional): object, keys: pattern `^[a-z][a-z0-9_]*$`, → `program` (below).
- `queries` (optional): list of `atomId` (see `reference/common`), no repeats. Query atoms it reads (by id).
- `writes` (optional): list of object. Capture screens it writes and with which actions.
  - `screen` (required): `atomId` (see `reference/common`).
  - `actions` (required): list of one of `create`, `edit`, `delete`, at least 1 items, no repeats.
- `hosts` (optional): list of `hostPort` (below), no repeats. Exact host:port it may reach (a name or an IPv4 address, or an IPv6 address in brackets). Nothing else leaves the machine.
- `secrets` (optional): list of object, at most 10 items. Keys the owner types on an engine screen. The code never reads a key: the engine puts it only in an https call to that key's own host:port, which must be in hosts (engine check, rule secret_host_not_asked). Names are unique (rule duplicate_id).
  - `name` (required): `name` (see `reference/common`).
  - `label` (required): `localizedLabel` (see `reference/common`). What the key is for, for the owner. Written by the AI.
  - `host` (required): `hostPort` (below).
- `files` (optional): list of text, pattern `^[A-Za-z0-9_][A-Za-z0-9_./-]{0,200}$`, no repeats. Files of the app it reads, as paths inside app/ written relative to it (data/rates.csv is app/data/rates.csv). They are data: changing them does not change the fingerprint.
- `calls` (optional): list of `atomRef` (see `reference/common`); , no repeats. Other atoms of the engine it calls (for example ai-step:app.<step>), never another function.
- `notify` (optional): true or false. Added within v1. It may notify people with ctx.notify(screen, record, {to, text}) about a record they can see: up to 140 characters, to the owner of the machine, the people it names and the business owner of the system (to: ["business_owner"]), on their computer and phone (functions.yaml, ctx.notify; notices.yaml). The owner approves it with the rest.

### hostPort

text, at most 260 characters, pattern `^((([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)|\[[0-9a-f:.]{2,45}\]):([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5])$`.
