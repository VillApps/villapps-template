# An action when a record is saved

The action deadlines below apply when there is no resource profile. See `function-ctx.md` to adjust them in `app/limits.json`.

How to make an action with code run by itself after a record of a screen is created, edited or deleted
(`triggers.on`). It belongs to `function.md`, which shows how to write the action, the orders screen `app.orders` and
how the owner approves it.

"Each new order asks the shipping service for a quote and keeps it." With `triggers.on` the action runs by itself
after a record of a screen is saved, with no one pressing anything:

```json file=app/functions/quote_new_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.quote_new_orders",
  "title": { "en": "Quote new orders", "es": "Cotizar pedidos nuevos" },
  "description": { "en": "For each new order, asks the shipping service for a quote and keeps its answer.", "es": "Por cada pedido nuevo, pide una cotización al servicio de envíos y guarda su respuesta." },
  "triggers": { "on": [{ "screen": "app.orders", "events": ["create"] }] },
  "asks": {
    "hosts": ["api.example.com:443"],
    "writes": [{ "screen": "app.shipping_quotes", "actions": ["create"] }]
  }
}
```

```js file=app/functions/quote_new_orders/main.js
export default async function (ctx) {
  let quoted = 0
  for (const change of ctx.event.changes) {
    for (const order of change.records) {
      if (ctx.cancelled()) return ctx.log('stopped after', quoted)
      const customer = encodeURIComponent(order.customer)
      const answer = await ctx.http(`https://api.example.com/v1/quotes?customer=${customer}`, {
        headers: { accept: 'application/json' },
      })
      if (answer.status !== 200) throw new Error(`The shipping service answered ${answer.status}`)
      await ctx.records.create('app.shipping_quotes', { order: order.id, quote: answer.body.slice(0, 500) })
      quoted += 1
    }
  }
  ctx.log('quoted', quoted)
  return { quoted }
}
```

```json file=app/screens/shipping_quotes/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.shipping_quotes",
  "title": { "en": "Shipping quotes", "es": "Cotizaciones de envío" },
  "table": "shipping_quotes",
  "fields": [
    { "name": "order", "label": { "en": "Order", "es": "Pedido" }, "type": "relation", "relation": { "screen": "app.orders", "display": ["customer"] }, "required": true },
    { "name": "quote", "label": { "en": "Quote", "es": "Cotización" }, "type": "text", "max": 500 }
  ],
  "list": { "columns": ["id", "order", "quote"], "order": { "column": "id", "dir": "desc" } }
}
```

- **When.** `on` lists screens and what happens to their records: `create`, `edit`, `delete`, or `reload` (the
  one-time load filled the whole table, or a load of mode `replace` did: `load.md`). The action runs after the change is saved, while the engine runs, with or
  without the app's window open, **whoever saved it**: a person on a screen, an AI, a batch, the one-time load, a
  load of Excel or CSV, or another action.
- **One run per save, not per record.** A save of many records at once (a batch of up to 100, a load) is one run with
  all of them. Always go through `ctx.event.changes` and each one's `records`, as above.
- **What `ctx.event` has.** `type` (in every `ctx.event`; here always `change`), `link` (1, or more when another action's write ran it), `by` (who saved: `owner`, `ai`,
  `ai:<name>`, `person:<account>`), `function` (the action that saved it, or `null`) and `changes`, one per screen and
  event: `{ screen, event, count, records }`. In `records` each record arrives as `ctx.selection` brings them (its
  `id` and its fields by name), only with what the action's group may see: for `create` and `edit` the record as it
  is now (an `edit` also brings `fields`, the fields that changed), for `delete` the record as it was, for `reload`
  none (only `count`). At most `action_max_records` records reach one run (1 000 by default), and a
  save of over `change_max_records` (2 000) brings only the count; both are raised in `limits.md`. When `count` is
  larger, read the rest with a query.
- **Whose permissions.** Nobody calls it, so, as with a schedule, the owner chooses when approving it which group it
  runs as (`ai` or `owner`), always cut to `asks`. It gets no input (`ctx.input` is `null`) and has the time limit of
  a run someone starts (`timeout`, 60 s by default, 120 at most).
- **The save is not undone.** The record is already saved when the action runs: if the action fails, the record stays
  and the owner sees, on the engine's screen, the last change it did not run or failed with, and why. An action cannot
  refuse or undo a save; for that, use the rules of the screen (`capture-screen.md`).
- **No loops.** What an action writes never runs that same action again. When actions run each other (one writes
  what another listens to), the chain runs up to its third link; the fourth does not run, and its run says so
  (`function_chain_limit`). Do not build a chain longer than three.
- **Restarts.** A change saved just before the engine stopped runs its action when the engine starts again; a run cut
  by the stop stays `interrupted` (reason `restart`) and is not repeated.
