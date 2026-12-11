# Pieces of a capture screen

"Show each delivery with its lines." "Tell me what is late." "Let me capture fifty in a row." A capture screen does this with
keys of its `screen.json`; the base draws them and the engine applies the permissions, rows and fields of whoever looks.

This deliveries screen uses every piece. Take only the ones asked for.

```json file=app/screens/deliveries/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.deliveries",
  "title": { "en": "Deliveries", "es": "Entregas" },
  "table": "deliveries",
  "fields": [
    { "name": "client", "label": { "en": "Client", "es": "Cliente" }, "type": "relation", "relation": { "screen": "app.clients", "display": ["name"] }, "required": true },
    { "name": "barcode", "label": { "en": "Code", "es": "Código" }, "type": "code" },
    { "name": "status", "label": { "en": "Status", "es": "Estado" }, "type": "choice", "options": ["open", "delivered"], "default": "open" },
    { "name": "delivered", "label": { "en": "Delivered", "es": "Entregado" }, "type": "boolean", "default": false },
    { "name": "promised", "label": { "en": "Promised for", "es": "Prometido para" }, "type": "date", "expires": { "notice_days": 3 } },
    { "name": "address", "label": { "en": "Address", "es": "Dirección" }, "type": "location" },
    { "name": "notes", "label": { "en": "Notes", "es": "Notas" }, "type": "text", "max": 2000 },
    { "name": "part_of", "label": { "en": "Part of", "es": "Parte de" }, "type": "relation", "relation": { "screen": "app.deliveries", "display": ["barcode"] } },
    { "name": "photos", "label": { "en": "Photos", "es": "Fotos" }, "type": "photo", "max_count": 4 }
  ],
  "list": {
    "columns": ["client", "client_city", "status", "promised", "notes"],
    "order": { "column": "promised" },
    "search": ["barcode", "notes"],
    "hierarchy": "part_of",
    "wrap": ["notes"]
  },
  "joins": [
    { "via": "client", "columns": [{ "name": "client_city", "field": "city" }] }
  ],
  "details": [
    { "screen": "app.delivery_lines", "by": "delivery", "title": { "en": "Lines", "es": "Renglones" } }
  ],
  "details_position": "right",
  "pending": { "field": "promised", "due": true },
  "derive": {
    "when": "delivered",
    "screen": "app.visits",
    "title": { "en": "Log the visit?", "es": "¿Registrar la visita?" },
    "fields": [
      { "field": "place", "from": "barcode" },
      { "field": "visited_on", "from": "promised" },
      { "field": "follow_up", "value": true }
    ]
  },
  "capture": {
    "sequences": [
      { "id": "intake", "name": { "en": "New deliveries", "es": "Entregas nuevas" }, "steps": ["barcode", "photos"], "in_series": true, "keep": ["client"] }
    ],
    "update": [
      { "id": "deliver", "name": { "en": "Where it is", "es": "Dónde está" }, "steps": ["barcode", "address"], "at_end": "save" }
    ]
  },
  "panel": true
}
```

It needs the three screens it names. `app.visits` is the one in `capture-screen.md`, which itself points to `app.tasks`, in
`add-a-field.md`; the other two:

```json file=app/screens/clients/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.clients",
  "title": { "en": "Clients", "es": "Clientes" },
  "table": "clients",
  "fields": [
    { "name": "name", "label": { "en": "Name", "es": "Nombre" }, "type": "text", "required": true, "max": 120 },
    { "name": "city", "label": { "en": "City", "es": "Ciudad" }, "type": "text", "max": 80 }
  ],
  "list": { "columns": ["name", "city"], "search": ["name"] }
}
```

```json file=app/screens/delivery_lines/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.delivery_lines",
  "title": { "en": "Delivery lines", "es": "Renglones de entrega" },
  "hidden": true,
  "table": "delivery_lines",
  "fields": [
    { "name": "delivery", "label": { "en": "Delivery", "es": "Entrega" }, "type": "relation", "relation": { "screen": "app.deliveries", "display": ["barcode"] }, "required": true },
    { "name": "product", "label": { "en": "Product", "es": "Producto" }, "type": "text", "required": true, "max": 120 },
    { "name": "amount", "label": { "en": "Amount", "es": "Importe" }, "type": "currency", "min": 0 }
  ],
  "list": { "columns": ["product", "amount"], "totals": ["amount"] }
}
```

## Each piece

| The person asks for… | Key | What it does |
|---|---|---|
| "its lines below" | `details` (up to 3), `details_position` | the records of another screen that point to this one by `by` (a relation, or an integer with the id); opening one opens its form, and New comes already linked. A record not saved yet shows none |
| "the client's city in the list" | `joins` | read-only columns from the record a `relation` points to; put their `name` in `list.columns` |
| "what is waiting for me" | `pending` | its count shows next to the menu entry and in the home page; opening it filters the list. One field and one of `equals`, `greater_than`, `less_than` or `due`. To be told when a record enters it, `notices.pending` (`capture-screen.md`) |
| "when I mark it, start the other record" | `derive` | when the boolean `when` turns true on saving, opens the form of another screen filled by `fields`; the person saves or discards it |
| "some totals of mine under the list" | `panel` | a `Panel.tsx` next to `screen.json` |
| "scan one after another" | `capture` | a button that runs fields in a row |
| "as a tree" | `list.hierarchy` | indents by the field that points to the parent, over the page shown |
| "the whole text" | `list.wrap` | those columns show on several lines |
| "what has expired" | `expires` on a `date` | marks and filter of validity |
| "what is close" | a `location` field | "Near…" in the list, nothing to declare |
| "arrange the form" | `layout` | `home-and-brand.md` |

- A piece wrong in its own file makes that file invalid and says the rule (`npm run check`); a piece that stops fitting
  because another file changed is left out alone, and the rest of the screen goes on.
- A field or screen the person keeps from someone takes with it the columns, counts and details that use it.

## Pending

`due` is for a date with `expires` and counts what has expired and what is about to. For anything else, one operator:

```json fragment=screen-part
{ "pending": { "field": "status", "equals": "open" } }
```

## Capture sequences

- `sequences` create; `update` finds a record by its first step (a `code` or `nfc`) and changes the other steps.
- Steps are fields of type `code`, `nfc`, `text`, `location`, `photo`, `video`, `audio`, `file`, `reading` or `scan`, up to
  8; a reader that types moves on by itself, and a step this computer cannot capture (`reading`, `scan`) is left to the
  form. Up to 3 sequences between the two lists.
- `at_end`: `form` (default) shows the record before saving; `save` saves it by itself if it is valid. `in_series` starts
  again after each save; `keep` carries those fields to the next one. A field of `keep` cannot be a step (rule
  `capture_keep_is_step`), and with `keep` the first round always ends in the form, also with `save`: the person fills them
  there.
- A code already in the table is said, with Open or Continue; the series does not stop.

## A panel of your own

```tsx file=app/screens/deliveries/Panel.tsx
import { useT, type PanelProps } from '@villapps/base'

// Live: the records ticked in the list, and a way to read the list again.
export default function DeliveriesPanel({ selection, refresh }: PanelProps) {
  const t = useT()
  return (
    <p>
      {t('deliveries.selected', { n: selection.ids.length })}{' '}
      <button type="button" onClick={refresh}>
        {t('deliveries.refresh')}
      </button>
    </p>
  )
}
```

```json fragment=messages
{
  "deliveries.selected": "{n} deliveries selected",
  "deliveries.selected.one": "{n} delivery selected",
  "deliveries.refresh": "Read again"
}
```

It is page code, like a `View.tsx` (`own-view.md`): it reads with `useQuery` and acts with the same permissions. To do
something with the ticked records, use an action with code (`function.md`).

## Reading them as an AI

`read` brings the joined columns like any other and takes the same filters:

```text
{ "screen": "app.deliveries", "filter": [{ "field": "promised", "op": "validity", "value": "attention" }] }
```

`validity` is `expired`, `expiring`, `attention` (both) or `valid`. With `near` (without `order`) the answer comes nearest
first, with `distances` in metres:

```text
{ "screen": "app.deliveries", "near": { "field": "address", "lat": 48.8566, "lng": 2.3522, "radius": { "value": 5, "unit": "km" } } }
```
