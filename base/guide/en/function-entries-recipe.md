# Recipe: notify me when someone enters from a new computer

"Notify me when someone enters from a new computer, over the internet or outside hours": the whole recipe. It belongs
to `function.md`; what `triggers.entries`, `ctx.event` and `ctx.notify` do is in `function-entries.md`.

The action runs by itself on each entry (`entered`) and each refused entry (`refused`); `ctx.event` brings `type`,
`name`, `group`, `device` (`{ id, name, system, new }`), `route`, `phone`, `at` (UTC), `local` (the machine's wall
time) and `rule`. `ctx.notify` needs `"notify": true` in `asks` and a text of at most 140 characters.

It touches only `app/`: a screen that keeps each entry and an action that writes it and notifies when it matters. The
screen has no `notices`: the action decides who is told (manual notices work on a screen without them, unless the owner
turned its notices off).

```json file=app/screens/entries/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.entries",
  "title": { "en": "Entries", "es": "Entradas" },
  "table": "entries",
  "fields": [
    { "name": "who", "label": { "en": "Who", "es": "Quién" }, "type": "text", "max": 120 },
    { "name": "group", "label": { "en": "Group", "es": "Grupo" }, "type": "text", "max": 60 },
    { "name": "device", "label": { "en": "Device", "es": "Dispositivo" }, "type": "text", "max": 120 },
    { "name": "new_device", "label": { "en": "New device", "es": "Dispositivo nuevo" }, "type": "boolean", "default": false },
    { "name": "route", "label": { "en": "Route", "es": "Ruta" }, "type": "choice", "options": ["local", "private_network", "internet"] },
    { "name": "phone", "label": { "en": "Phone", "es": "Teléfono" }, "type": "boolean", "default": false },
    { "name": "entered_at", "label": { "en": "When", "es": "Cuándo" }, "type": "datetime" },
    { "name": "refused_rule", "label": { "en": "Refused because", "es": "Rechazada por" }, "type": "text", "max": 120 },
    { "name": "summary", "label": { "en": "Summary", "es": "Resumen" }, "type": "text", "max": 140 }
  ],
  "list": { "columns": ["id", "entered_at", "who", "device", "route", "summary"], "order": { "column": "id", "dir": "desc" } }
}
```

```json file=app/functions/notify_entries/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.notify_entries",
  "title": { "en": "Notify entries", "es": "Avisar entradas" },
  "description": { "en": "Keeps each entry or refusal and tells the owner when it is a new device, comes over the internet, is outside hours or was refused.", "es": "Guarda cada entrada o rechazo y avisa al dueño si es un dispositivo nuevo, llega por internet, es fuera de horario o fue rechazada." },
  "triggers": { "entries": { "events": ["entered", "refused"] } },
  "asks": {
    "writes": [{ "screen": "app.entries", "actions": ["create"] }],
    "notify": true
  }
}
```

```js file=app/functions/notify_entries/main.js
const WORK_DAYS = [1, 2, 3, 4, 5]
const WORK_FROM = 8
const WORK_TO = 18

export default async function (ctx) {
  const e = ctx.event
  const outsideHours = !WORK_DAYS.includes(e.local.weekday) || e.local.hour < WORK_FROM || e.local.hour >= WORK_TO
  const reasons = []
  if (e.type === 'refused') reasons.push('refused')
  if (e.device.new === true) reasons.push('new device')
  if (e.route === 'internet') reasons.push('internet')
  if (e.outside_hours ?? outsideHours) reasons.push('outside hours')

  const device = e.device.name ?? ''
  const summary = `${e.name} (${e.group}), ${device}, ${e.route}${reasons.length ? ': ' + reasons.join(', ') : ''}`.slice(0, 140)
  const values = {
    who: e.name,
    group: e.group,
    device,
    new_device: e.device.new === true,
    route: e.route,
    phone: Boolean(e.phone),
    entered_at: e.at,
    summary,
  }
  if (e.rule) values.refused_rule = e.rule
  const created = await ctx.records.create('app.entries', values)
  if (reasons.length === 0) return { notified: false }

  await ctx.notify('app.entries', created.record.id, { to: ['owner'], text: summary })
  return { notified: true, reasons }
}
```

- **Tell the person, in plain words**, what waits for them: that the action `app.notify_entries` needs their approval on the
  engine's screen (it will show that it writes `app.entries`, notifies and runs on each entry), and **which group it
  should run as**. It has to be a group that sees `app.entries`; if it runs as the AI group, the AI can read what the
  action stores (names, devices, routes). Any later change to the code sends it back to waiting for approval.
- The record is saved first and then the notice goes out: if the notice is refused (a cap, notices turned off), the
  run fails but the entry stays kept.
- **Outside hours** is worked out by the action: `WORK_DAYS` (0 is Sunday), `WORK_FROM` and `WORK_TO` at the top of
  `main.js` are the working days and hours, in the local time of the machine the engine runs on; change them to the
  business's. The action compares them with `e.local.weekday` and `e.local.hour`; `e.at` and `Date` are UTC.
- Add the fields to the screen before the action: `ctx.records.create` refuses a value that does not fit.
- **Test it.** The tests of `function-test.md` do not run the code: after approving it, enter once from a computer or phone that
  is not the owner's and look at the list and the notice.
