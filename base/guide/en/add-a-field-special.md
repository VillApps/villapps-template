# Money, codes, places and days that expire

Each block is one entry of `fields` of a capture screen (`add-a-field.md`). Only the rules that apply to a type are
accepted (the engine rejects the others and says which).

```json fragment=field
{ "name": "price", "label": { "en": "Price", "es": "Precio" }, "type": "currency" }
```

```json fragment=field
{ "name": "barcode", "label": { "en": "Barcode", "es": "Código de barras" }, "type": "code", "formats": ["ean13", "upc_a"] }
```

```json fragment=field
{ "name": "manual", "label": { "en": "Manual", "es": "Manual" }, "type": "link" }
```

```json fragment=field
{ "name": "place", "label": { "en": "Place", "es": "Lugar" }, "type": "location" }
```

```json fragment=field
{ "name": "tag", "label": { "en": "Tag", "es": "Etiqueta" }, "type": "nfc" }
```

```json fragment=field
{ "name": "valid_until", "label": { "en": "Valid until", "es": "Vence el" }, "type": "date", "expires": { "notice_days": 15, "reject": true } }
```

- `currency` is exact text with 2 decimals. The symbol and how many decimals are shown (0 or 2) come
  from `currency` in `app/app.json`; without it, `$`:

```json fragment=app-part
{ "currency": { "code": "EUR", "decimals": 2 } }
```

- `code` with `formats` takes only those symbologies, with their check digit; without it, any text. A connected reader
  types into the field. `nfc` takes up to 130 bytes; a reader that types fills it. Leading zeros are kept in both.
- `link` takes only `https://`. `location` is `latitude,longitude` (typed, or the person's "Use where I am"); a list
  with one offers "Near…" by itself (`screen-pieces.md`).
- The form of a `location` shows its map, also in a capture sequence: tapping it or dragging the marker sets the point
  (nothing is saved until the form is). There is nothing to declare. The background comes from an outside provider that
  sees the area looked at and the IP address, so each person accepts it first. You do not choose the provider, read its
  key or turn it off: the owner does, on an engine screen (which the page may ask to open with `openPanel("map")`).
- `expires` is for a `date`: the list and the form say whether it is expired, about to expire (`notice_days` before,
  30 by default) or today, and the list filters by it. With `reject`, a day already past is not saved.
- A list cannot be filtered by `location`, `reading`, `bluetooth`, `serial` or a file type, nor ordered by `location` or
  a file type.
