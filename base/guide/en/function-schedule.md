# An action on a schedule

The action deadlines below apply when there is no resource profile. See `function-ctx.md` to adjust them in `app/limits.json`.

How to make an action with code run by itself every so many minutes, hours or days (`triggers.every`). It belongs to
`function.md`, which shows how to write the action and how the owner approves it.

"Every hour, note how many orders are still open." With `triggers.every` the action runs by itself, with no one
pressing anything:

```json file=app/functions/count_open_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.count_open_orders",
  "title": { "en": "Count open orders", "es": "Contar pedidos abiertos" },
  "description": { "en": "Every hour, writes in its log how many orders are still open.", "es": "Cada hora, anota en su bitácora cuántos pedidos siguen abiertos." },
  "triggers": { "every": "1h" },
  "asks": { "queries": ["app.open_orders_count"] }
}
```

```js file=app/functions/count_open_orders/main.js
export default async function (ctx) {
  const answer = await ctx.query('app.open_orders_count', {})
  const open = answer.rows[0][0]
  ctx.log('open orders', open)
  return { open }
}
```

```json file=app/queries/open_orders_count.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.open_orders_count",
  "title": { "en": "Open orders", "es": "Pedidos abiertos" },
  "description": { "en": "How many orders are still open.", "es": "Cuántos pedidos siguen abiertos." },
  "sql": "select count(*)::integer as open from orders where status = 'open'"
}
```

- **When.** `every` is a number and `m` (minutes), `h` (hours) or `d` (days), such as `"30m"`, `"6h"` or `"1d"`, at
  most 366 days. The action runs as
  soon as the owner approves it, and then each time that much has passed since its last scheduled run began. It runs
  while the engine runs, with or without the app's window open, and also on a server.
- **Where it runs by itself.** `every_in` says in which copy of the app it runs by itself: `"development"` (the folder
  it is built in), `"production"` (the app in production mode, or installed on another computer or server) or `"both"`,
  which applies if you leave it out. For "by hand in development, by itself in production":
  `"triggers": { "every": "1h", "every_in": "production" }`. It travels with the app, and the owner sees it when
  approving. Where it does not run by itself, the action still runs by hand (its button, or the AI). If the computer has
  schedules turned off in its `data/limits.json`, it does not run by itself there, whatever the action says.
- **Once per period.** If the engine was off for several periods, it runs once when it starts again, not once for each.
  A restart never repeats a run that already began in its period, even one cut off when the engine stopped (that run
  stays `interrupted`, with the reason `restart`). While a run is still waiting or running, no other one starts.
- **Whose permissions.** Nobody calls a scheduled run, so the owner chooses, when approving it, which group it runs
  as: the AI's (`ai`) or the owner's own (`owner`), always cut to `asks`. It gets no input (`ctx.input` is `null`).
- **What is kept.** The last 200 runs of each action (change it with `action_kept_runs` in `app/limits.json`), each with its result and its log: write in the log
  (`ctx.log`) what the person will want to check later. The owner or an administrator can also run it by hand, like
  any action (`function.md`); then it has the same time limit as when scheduled: `timeout` is 600 seconds by
  default and 3600 at most, instead of 60 and 120.
- **On a server** the owner approves it, like everything else, from the account's admin device.
