# Capture sequences of a capture screen

A button of the list that captures several fields in a row ("scan one after another"); part of `screen-pieces.md`.
It is the `capture` key of the screen's `screen.json`, with `sequences` and `update` lists of
`{ id, name, steps, at_end, in_series, keep }`, as in the deliveries screen of that page:

```json fragment=screen-part
{ "capture": { "sequences": [{ "id": "intake", "name": { "en": "New deliveries", "es": "Entregas nuevas" }, "steps": ["barcode", "photos"], "in_series": true, "keep": ["client"] }] } }
```

- `sequences` create; `update` finds a record by its first step (a `code` or `nfc`) and changes the other steps.
- Steps are fields of type `code`, `nfc`, `text`, `location`, `photo`, `video`, `audio`, `file`, `reading` or `scan`, up to
  8; a reader that types moves on by itself, and a step this computer cannot capture (`reading`, `scan`) is left to the
  form. Up to 3 sequences between the two lists.
- `at_end`: `form` (default) shows the record before saving; `save` saves it by itself if it is valid. `in_series` starts
  again after each save; `keep` carries those fields to the next one. A field of `keep` cannot be a step (rule
  `capture_keep_is_step`), and with `keep` the first round always ends in the form, also with `save`: the person fills them
  there.
- A code already in the table is said, with Open or Continue; the series does not stop.
