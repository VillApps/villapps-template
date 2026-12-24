# An action with code

The action deadlines below apply when there is no resource profile. See `function-ctx.md` to adjust them in `app/limits.json`.

How to add an action that runs your JavaScript and run it from a button in a list or a view of your own; the rest is
under "More".

"Charge the selected orders." When the app has to **do something only code can do** (change many records by a rule,
run a calculation, go through a long loop) and no screen, query or AI step does it, the request is an **action with
code** (a `function` atom): one JavaScript file the engine runs in a separate process with no access of its own. It
can also run by itself (on a schedule, when a record is saved, when someone enters), and a connected AI can run it as
a tool (`ai-tool.md`).

- The code never touches the database or the disk. Everything it reads and writes goes through the engine, with the
  permissions of **whoever runs it**, cut to what the action asks for (`asks`).
- **The owner approves it** (section 3). Neither you (the AI) nor the page can: say in plain words that it waits for
  the owner and what it will ask for.
- Use code only when no atom does it: a capture screen saves, a query reads, an AI step judges.

## 1. The action

`app/functions/<name>/function.json` and, next to it, `main.js`. The id is `app.<name>`.

```json file=app/functions/charge_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.charge_orders",
  "title": { "en": "Charge orders", "es": "Cobrar pedidos" },
  "description": { "en": "Marks the chosen orders as charged.", "es": "Marca los pedidos elegidos como cobrados." },
  "timeout": 90,
  "triggers": {
    "buttons": [
      { "screen": "app.orders", "label": { "en": "Charge", "es": "Cobrar" }, "selection": "many" }
    ]
  },
  "asks": {
    "writes": [{ "screen": "app.orders", "actions": ["edit"] }]
  }
}
```

The orders come from a capture screen (`capture-screen.md`):

```json file=app/screens/orders/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.orders",
  "title": { "en": "Orders", "es": "Pedidos" },
  "table": "orders",
  "fields": [
    { "name": "customer", "label": { "en": "Customer", "es": "Cliente" }, "type": "text", "required": true, "max": 120 },
    { "name": "status", "label": { "en": "Status", "es": "Estado" }, "type": "choice", "options": ["open", "charged"], "default": "open" }
  ],
  "list": { "columns": ["id", "customer", "status"], "order": { "column": "id", "dir": "desc" } }
}
```

- `title` and `description` say what the action does, for the person. The owner sees them apart from what the engine
  works out from `asks`, so write what the code really does.
- `input` is the shape of the data the caller gives (a bounded JSON Schema: `type`, `properties`, `required`, `enum`,
  limits; no `$ref`, `pattern` or `format`), nested as deep as you need. Input that does not fit is refused before the
  code starts. Without `input`, the action takes none.
- `triggers.buttons` puts a button in the list of a capture screen. `selection` is `none` (no records), `one` or
  `many` (the records the person chose). A button sends no input (`null`), so an action with a button declares no
  `input`; if it is also called with input from elsewhere, its `input` must admit `null` (`"type": ["object", "null"]`),
  or every press is refused with `function_input_invalid`.
- `triggers.every`, `triggers.on` and `triggers.entries` run it by itself: see "More". `triggers.every_in` says whether
  the schedule runs only in development, only in production or in both (`function-schedule.md`).
- `timeout`: seconds for one run, 60 by default and 120 at most when someone starts it; a scheduled run has 600 by
  default and 3600 at most.
- Each property, with its rule: `reference/function.md`.

## 2. The code

`main.js` is **one module**: no `import`, at most 1 MiB (`limits.md`), UTF-8, with a default `async function (ctx)`. If the action
needs a library or several files, write `index.js` instead (`function-libraries.md`). Whatever it returns (anything
that is JSON) is the run's result; if it throws, the run fails and the error keeps its name and message.

```js file=app/functions/charge_orders/main.js
export default async function (ctx) {
  const orders = ctx.selection.records
  let charged = 0
  for (const order of orders) {
    if (ctx.cancelled()) break
    await ctx.records.update('app.orders', order.id, { status: 'charged' })
    charged += 1
    ctx.progress({ charged, of: orders.length })
  }
  ctx.log('charged', charged)
  return { charged, skipped: orders.length - charged }
}
```

Everything `ctx` has, what `asks` may list and the limits of a run: `function-ctx.md`. Use nothing that is not there.

## 3. Who approves it

- **The owner approves it**, exactly what it asks for, on the engine's screen, which shows in plain words what it
  reads, what it writes, where it goes out, which keys it uses and when it runs, apart from the texts you wrote. Until
  then the run answers `409` with the rule `function_not_approved`.
- **Any change waits again.** Editing `main.js` or `function.json`, the text of a query it asks for, or renaming it,
  sends it back to waiting for approval. Tell the person to approve it again after each change.
- **Nobody else approves.** Not the AI, not a page of the app, not a test. Do not look for a way around it.
- **It runs with the permissions of whoever runs it.** A person who may not edit orders gets the refusal even if the
  action asked for it, and the action never does more than its `asks` even if the person may.
- **What has started does not depend on the window.** Closing it, renewing the session, changing the theme or saving
  another file of the app does not lose what the run is about to save. Taking away the person's access or permission,
  closing their session from the engine, or revoking or changing the action does: that write answers
  `permission_denied`.

## 4. The button in a list

Nothing to write in the screen: the base draws, in the list of `app.orders`, a button with the `label` of each action
the person may run, and only then (an action that is not approved, or not granted to them, shows no button). Running
it is the grant `function:app.charge_orders` (or the whole app): the page acts with the AI's permissions, so the `ai`
group needs it and, for a guest, their group too (`people.md`); they must also see the list's screen. Only the person
grants it, on the engine's screens: put that atom in the action's `suggested_grants` so it is suggested to them
(`permissions.md`); without the grant, nobody sees the button. With `selection: "many"` the list gets a checkbox per
row and the button works only with at least one chosen; with `one`, with exactly one. While it runs the button shows
its progress and a Cancel; at the end it shows what the action returned for a moment, or the error by its name
(`RangeError: …`).

## 5. From a view of your own

`useFunction()` gives `runAndWait(id, { input })`: it runs the action, waits and returns its result, and throws
`FunctionRunError` (with `errorName` or `reason`) if the code failed or the run was interrupted, or the engine's error
if it refused to start (`functionRule(error)` gives its rule). See `own-view-action.md`.

## More

- `function-ctx.md` — everything `ctx` has, the whole of `asks`, refused calls and the limits of a run.
- `function-http.md` — calling a service on the internet, with keys the code never sees.
- `function-schedule.md` — running it every so many minutes, hours or days (`triggers.every`).
- `function-on-save.md` — running it after a record is created, edited or deleted (`triggers.on`).
- `function-entries.md` — running it when someone enters or is refused (`triggers.entries`); `ctx.notify`.
- `function-entries-recipe.md` — notifying the owner of an entry from a new device, the internet or outside hours.
- `function-test.md` — testing it with no engine.
- `function-libraries.md` — libraries and several files (`index.js`).
- `function-python.md` — packaging a Python program with libraries or a model.
