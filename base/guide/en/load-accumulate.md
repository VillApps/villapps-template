# A load that accumulates

A load that adds new rows and updates existing ones by a key, leaving what the file does not mention; part of `load.md`.

A load is `app/loads/<name>/load.json` (id `app.<name>`): it reads a spreadsheet into the table of one capture screen,
`from` being the heading of the file and `to` the field (`load.md`).

This one **accumulates**: a row whose `key` is not in the table enters; one whose key is there updates the fields the load
names and leaves the others; what the file does not mention stays. `key` (1 to 4 fields) is mandatory and each of its
fields is the target of a column.

```json file=app/loads/visits_file/load.json
{
  "$schema": "../../../base/schemas/load.schema.json",
  "kind": "load",
  "id": "app.visits_file",
  "title": { "en": "Visits from a file", "es": "Visitas desde un archivo" },
  "source": { "file_pattern": "visits*.csv" },
  "format": { "csv": { "delimiter": ";", "encoding": "windows-1252" }, "number": { "decimal": ",", "thousands": "." } },
  "target": { "screen": "app.visits", "mode": "accumulate", "key": ["place", "visited_on"] },
  "columns": [
    { "from": "Place", "to": "place", "required": true },
    { "from": "Date", "to": "visited_on", "required": true, "formats": ["dd/mm/yyyy", "yyyy-mm-dd"] },
    { "from": "Cost", "to": "cost" },
    { "from": "Follow up", "to": "follow_up", "boolean": { "true_values": ["x"] } }
  ]
}
```

- A row with an empty cell in its `key` always enters as new: make those columns `required`. The preview and the run say
  how many there are (`load_key_incomplete`). The exception: if someone deleted by hand a row with that same incomplete key, the run leaves
  those rows out and says how many (`load_key_incomplete_omitted`).
- **What a person deleted does not come back.** Accumulate remembers the key of a record deleted by hand and leaves that
  row out (`omitted`) until someone captures that key again.
