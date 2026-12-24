# What the code of an action can use

Everything `ctx` has, the whole list of what an action asks for (`asks`) and the limits of a run. It belongs to
`function.md`, which shows how to write an action with code.

The code is `app/functions/<name>/main.js`: one module with a default `async function (ctx)`, which the engine runs in
a separate process with no access of its own. Everything it reads and writes goes through `ctx`, with the permissions
of whoever runs it, cut to what the action lists in `asks`; the owner approves exactly that.

## What `ctx` has

What `ctx` has for now (nothing else exists yet; do not use anything else):

| `ctx` | What it is |
|---|---|
| `ctx.input` | The input the caller gave, already checked against `input` |
| `ctx.selection` | From a list button: `{ screen, records }`. Only the records the person can see arrive in `records`, each with its `id` and its fields by name (`order.status`); a chosen record the person no longer sees does not arrive |
| `ctx.event` | When a saved change ran it (`triggers.on`): `{ type: 'change', link, by, function, changes }`, what was saved (`function-on-save.md`); when an entry did (`triggers.entries`): `{ type, at, person, name, group, device, route, phone, outside_hours, rule }` (`function-entries.md`); `null` otherwise |
| `ctx.query(id, params)` | Runs a query of `asks.queries` |
| `ctx.records.create(screen, values)` | Creates a record; `ctx.records.update(screen, id, values)` and `ctx.records.remove(screen, id)` change and delete one. The screen and the action go in `asks.writes` |
| `ctx.records.batch(operations)` | Saves a batch of record API operations. A denied or invalid operation rolls back the entire batch |
| `ctx.files.open({ screen, field, name, size, id?, values? })` | Starts an attachment for a new record or an update to `id`. Pass the total size in bytes |
| `ctx.files.part(base64)` | Sends one part in sequence as base64. Each part except the last is 1 MiB |
| `ctx.files.close()` | Checks and saves the file and record. Returns `record` and `sha256` |
| `ctx.files.attach({ file, screen, field, name?, id?, values? })` | Attaches a file a program left in its output folder. Returns `record` and `sha256` |
| `ctx.program(name, input)` | Runs an isolated program in `asks.programs` with JSON input and output |
| `ctx.read(path)` | Reads a text file of `app/` listed in `asks.files` (a path relative to `app/`) |
| `ctx.http(url, options)` | Calls a `host:port` of `asks.hosts` and answers `{ status, headers, body }` (`function-http.md`) |
| `ctx.secret(name)` | A stand-in for a key of `asks.secrets`, to put in a `ctx.http` call to that key's address (`function-http.md`) |
| `ctx.run(atom, input)` | Calls an AI step of `asks.calls` (`'ai-step:app.<step>'`) and answers what it answered (`ai-step.md`) |
| `ctx.notify(screen, record, { to, text })` | Sends a manual notice about a record; only with `asks.notify` (`function-entries.md`) |
| `ctx.log(...values)` | Writes a line to the run's log (kept: the first 100 and the last 99 lines) |
| `ctx.progress(value)` | Tells the person how far it is; the last value is kept |
| `ctx.cancelled()` | `true` once someone cancelled or the time is almost up: stop soon. From then on the run ends `interrupted` and a value it returns is not kept; what it already saved, its log and its progress are |
| `ctx.sleep(ms)` | Waits; it wakes early when the run is told to stop |

Every call to the engine can be refused (a table, field or row the caller may not use): the call throws an error with
the engine's message, and if the code does not catch it, the run fails with that name. Do not hide it.

## What it asks for

`asks` is the whole list of what the action may touch: `queries` (ids), `writes` (screens and actions: `create`,
`edit`, `delete`), `files` (paths in `app/`), `hosts` (`host:port` it calls), `secrets` (keys, each for one host;
`function-http.md`), `calls` (the AI steps it calls, as `ai-step:app.<step>`; never another action), `programs` (external programs and their dependencies) and `notify`
(`true` to send notices with `ctx.notify`; `function-entries.md`). Leave out what it does not need.

The owner approves exactly this list, and any change to it waits for approval again (`function.md`).

## App resources

Without a profile, a manual run defaults to 60 seconds and can take up to 120. A scheduled run defaults to 600 seconds and can take up to 3600. The engine stops the run at its deadline. Each action runs once at a time and takes up to 64 KiB of input. The app shares concurrency across different actions.

You or your AI can declare limits in `app/limits.json` using `base/schemas/limits.schema.json` (every key, in `limits.md`). It has an example.

The engine applies the smaller of each request and the machine budget. Inspect `limits` in the app details for requested and effective values, errors and reasons. Omitted fields retain the previous defaults. An invalid edit keeps the last valid profile in use. An action can declare a shorter deadline. Check `truncated` before computing totals.

Only the machine operator changes `data/limits.json` in the engine folder. Use the same keys for machine ceilings. To run by button only in development, set `{"schedules":{"my_app":false}}` there with your app ID. Use `true` on the production machine. Scheduling requires an approved action with `every`.

## Programs and files

An action that declares programs reserves one app slot and two machine processes. The JavaScript interpreter and the isolated program share the memory budget. The machine needs a concurrency of at least two.

This version supports external programs only on macOS with isolation available.

Keep the action itself in JavaScript. To use a Node library outside that interpreter, declare a package in `asks.programs` in `function.json`. For an entry named `sales`, put files in `app/programs/sales/` and call `await ctx.program('sales', ctx.input)`.

Declare `runtime` (`node`, `python` or `native`), `executable` (relative path in the package) and `files` (each relative path mapped to its lowercase hexadecimal SHA-256 digest). Include the executable, dependencies and, where applicable, `main.js` or `main.py`. The owner approves the exact version. A change requires a new approval. The program reads JSON from standard input and returns a JSON value on standard output, up to `action_output_max_bytes`. The last lines it writes to standard error go to the run's log, and a failure gives `exit_code` or `signal` in `details`. The engine rejects execution if isolation is unavailable. The app must use authorized `ctx` operations to handle data. With `network: true` it goes out to the addresses of `asks.hosts`; that and Python with libraries: `function-python.md`.

To generate files, request the screen in `asks.writes` and use a format the field accepts. Await each call before sending the next part. The file is published only after a successful close. A batch and a file close are separate transactions.

A program can also write files, such as a spreadsheet or a PDF, in its private `VILLAPPS_OUTPUT` folder, the only place it can write. Attach them with `ctx.files.attach` before the action returns, under the same permissions and limits of `ctx.files`. Example: `function-python.md`.
