# A notice from another service

An entry that receives a signed notice (a webhook) from another service, like a payment processor; part of `entry.md`.

An entry is a file `app/entries/<name>.json` (an `entry` atom) that says which capture screen it writes and which fields
it accepts; a person makes a link of it, and whoever has the link writes those fields and reads nothing (`entry.md`).

A payment processor posts a JSON message to an address (a webhook) and signs it with a secret.

```json file=app/screens/payments/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.payments",
  "title": { "en": "Payments", "es": "Cobros" },
  "table": "payments",
  "fields": [
    { "name": "payment", "label": { "en": "Payment id", "es": "Id del cobro" }, "type": "text", "required": true, "max": 120 },
    { "name": "event", "label": { "en": "What happened", "es": "Qué pasó" }, "type": "text", "required": true, "max": 120 },
    { "name": "amount", "label": { "en": "Amount", "es": "Importe" }, "type": "decimal", "decimals": 2 },
    { "name": "currency", "label": { "en": "Currency", "es": "Moneda" }, "type": "text", "max": 10 },
    { "name": "paid_at", "label": { "en": "Paid at", "es": "Pagado" }, "type": "datetime" }
  ],
  "list": { "columns": ["paid_at", "payment", "event", "amount", "currency"], "order": { "column": "id", "dir": "desc" } }
}
```

```json file=app/entries/payment_notice.json
{
  "$schema": "../../base/schemas/entry.schema.json",
  "kind": "entry",
  "id": "app.payment_notice",
  "title": { "en": "Payment notices", "es": "Avisos de cobro" },
  "description": { "en": "The payment processor tells each payment.", "es": "El procesador de pagos avisa cada cobro." },
  "mode": "hook",
  "screen": "app.payments",
  "values": {
    "payment": "/data/id",
    "event": "/type",
    "amount": "/data/amount",
    "currency": "/data/currency",
    "paid_at": "/data/paid_at"
  },
  "signature": { "scheme": "hmac-sha256", "header": "x-signature", "encoding": "hex", "prefix": "sha256=" }
}
```

- `values` says, for each field, where its value is in the message (a JSON Pointer). What is not there leaves the
  field without a value; if it is required, the notice is refused. A text also takes a number, a number also takes
  numeric text, a date takes the first ten characters of a time, and a datetime takes whole seconds since 1970.
- The amount is written as it comes: if the service sends it in the smallest unit (cents), declare an `integer` field
  and show it divided in your view.
- `signature` says how the service signs: `hmac-sha256`, with the `header`, its `encoding` (`hex` or `base64`) and the
  `prefix` before the signature if there is one; or `{ "scheme": "stripe" }` for that service's own header. Read the
  service's documentation: a notice whose signature does not check writes nothing.
- A hook only creates, its links live 365 days and take no `uses` (anyone could spend them with unsigned messages), and
  the same message sent twice through the same link is written once.
- **The owner makes its link and types its secret**, both on the engine's **Entries** screen: first the link, whose
  address goes to the service, then the secret the service gives back. Never ask for that secret in the chat, and
  never write it in a file. Until it is typed, notices wait, and one day later they are refused (`no_secret`).
- The service gets "received" as soon as the notice is kept, before the engine checks it: that answer does not mean it
  was written.
