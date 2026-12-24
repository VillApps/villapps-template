# How a load reads its file

Which values enter as they are, what to declare for the rest, and the caps of a file; part of `load.md`.

A load is `app/loads/<name>/load.json` (id `app.<name>`): it reads a spreadsheet into the table of one capture screen,
`from` being the heading of the file and `to` the field (`load.md`).

- **Reading is strict.** Without a declared format only what is unambiguous enters: `1234.56`, `-500`, ISO dates
  (`2026-03-04`), native Excel dates, yes/no words. Anything else rejects its row and says what to declare: `formats` (the
  date patterns, tried in order), `number` and `boolean`, for the whole file in `format` or for one column in it.
- An empty cell empties its field. A choice is read by its option as declared, a relation by the **id** of the record;
  a `multi_relation` field cannot be loaded, nor one with
  files (`attachment_person_only`: the person attaches them). A location, link, code, NFC or device field takes its text,
  checked as if typed; a past date in a field that `expires` enters (`reference/screen.md`). Extra decimals are rounded with a warning, never in a key.
- `cleaning` leaves out empty rows and rows of totals before anything else.
- Caps: 30 columns and 200,000 rows after the cleaning (both change in `limits.md`), and 4 MiB per row for every 30 columns
  the load names. Each property, with
  its rule: `reference/load.md`.
