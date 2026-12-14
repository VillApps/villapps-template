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
`function-http.md`), `calls` (the AI steps it calls, as `ai-step:app.<step>`; never another action) and `notify`
(`true` to send notices with `ctx.notify`; `function-entries.md`). Leave out what it does not need.

The owner approves exactly this list, and any change to it waits for approval again (`function.md`).

## Limits

60 seconds by default and 120 at most (600 and 3600 when scheduled); one run of an action at a time (the others wait
their turn); input of at most 64 KiB. A run that goes over its time is stopped.
