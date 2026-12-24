# Reference: the load atom

Generated from `base/schemas/load.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Load atom, a load of Excel or CSV into a capture screen (app/loads/<name>/load.json)

Added within v1 (capability loads). How a file is read into the table of one capture screen. This file only declares: previewing it writes nothing and running it is one transaction (loads.yaml). The type of each column is the type of its target field. Conversion is strict: without a declared format only what is unambiguous gets in (1234.56, -500, ISO yyyy-mm-dd dates, native Excel dates, yes/no words); everything else is a rejection that names what to declare. Reference load:<id>.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `load`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`).
- `description` (optional): `localizedDescription` (see `reference/common`).
- `source` (required): `loadSource` (below).
- `format` (optional): `format` (below).
- `target` (required): object. Where the rows go.
  - `screen` (required): `atomId` (see `reference/common`). A capture screen of the app (engine checks: rule unknown_reference if it does not exist, load_target_not_capture if it has its own view). For a table that people do not see, use a screen with hidden: true.
  - `mode` (required): one of `replace`, `accumulate`. replace: the table ends up with the rows of the file. accumulate: new rows are added and the ones already there by the key are updated; nothing else is touched.
  - `key` (optional): list of `fieldName` (see `reference/common`), from 1 to 4 items, no repeats. Fields that identify a row, required by accumulate and ignored by replace. Each one must be the target of a column (engine check, rule load_key_not_mapped).
  - When `mode` is `accumulate`:
    - must have `key`
- `columns` (required): list of `column` (below), at least 1 items. At most load_max_columns (app/limits.json, 30 by default; engine check, rule maxItems).
- `cleaning` (optional): object. Rows left out before converting; load_max_rows (app/limits.json, 200000 by default) counts after this.
  - `drop_empty_rows` (optional): true or false. Default false.
  - `drop_rows_with` (optional): object. Rows whose cell in that file column is one of these values, without counting case or outer spaces (TOTAL, Subtotal).
    - `column` (required): `header` (below).
    - `values` (required): list of text, from 1 to 60 characters, from 1 to 20 items.
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Parts used above

### header

A header of the file, exactly as it is written there (outer spaces trimmed). text, from 1 to 80 characters.

### filePattern

Name of the file inside app/data/ with its extension, where * stands for anything and case does not count. No folders. The newest match is read. text, pattern `^[^/\\]{1,120}$`.

### sheet

XLSX only: the sheet by position from 1 or by its exact name. Default: the first one. integer, from 1 to 1000 or text, from 1 to 120 characters.

### headerRow

Row of the headers, from 1 (default 1). If that row is empty, the next one with content. integer, from 1 to 50.

### loadSource

Which file, which sheet and in which row the headers are.

#### Properties

- `file_pattern` (required): `filePattern` (below).
- `sheet` (optional): `sheet` (below).
- `header_row` (optional): `headerRow` (below).

### csvFormat

#### Properties

- `delimiter` (optional): text, from 1 to 1 characters. One character, default a comma; never a quote or a line break (engine check, rule load_format_invalid).
- `encoding` (optional): text, from 1 to 40 characters. A WHATWG encoding label (utf-8, windows-1252, utf-16le...), default utf-8 (engine check, rule load_format_invalid).

### numberFormat

How numbers are written. decimal and thousands may not be the same character, counting decimal as . when absent (engine check, rule load_format_invalid).

#### Properties

- `decimal` (optional): one of `.`, `,`.
- `thousands` (optional): one of `.`, `,`, ` `, `'`, ``. Grouping character; the empty text means no grouping.
- `parentheses_negative` (optional): true or false. (500.00) is -500.00. Default true.
- `trailing_sign` (optional): true or false. 500- is -500. Default false.
- `percent` (optional): true or false. 15% is 0.15. Default false.

### booleanFormat

Words added to the built-in ones (yes/no, si/no, true/false, 1/0...), without counting case. The same word may not be in both lists (engine check, rule load_format_invalid).

#### Properties

- `true_values` (optional): `words` (below).
- `false_values` (optional): `words` (below).

### words

list of text, from 1 to 40 characters, from 1 to 20 items.

### format

How the whole file is read. A column can differ.

#### Properties

- `csv` (optional): `csvFormat` (below).
- `number` (optional): `numberFormat` (below).
- `boolean` (optional): `booleanFormat` (below).

### dateFormats

Date formats, tried in order. Tokens yyyy yy mm m mmm mmmm dd d hh h mi ss ap; any other character that is not a letter is literal (dd-mmm-yyyy reads 04-mar-2026). mm is the month and mi the minutes; yy is 1950 to 2049; excel reads the serial number of Excel. A pattern needs year, month and day, names each part once, and ap, mi or ss need an hour (engine check, rule load_date_pattern_invalid). list of text, from 1 to 40 characters, from 1 to 6 items.

### column

#### Properties

- `from` (required): `header` (below).
- `to` (required): `fieldName` (see `reference/common`). A field of the target screen (engine checks: rule load_field_unknown; load_field_not_loadable for a multi_relation, which is not a column; attachment_person_only for a field of files, which only a person uploads; load_column_repeated when two columns name the same field). A relation receives the id of the related record as a whole number.
- `required` (optional): true or false. An empty cell rejects its row. Default false; the field's own rules apply anyway.
- `formats` (optional): `dateFormats` (below).
- `number` (optional): `numberFormat` (below).
- `boolean` (optional): `booleanFormat` (below).
