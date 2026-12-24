# Referencia: el átomo load

Generada de `base/schemas/load.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Load atom, a load of Excel or CSV into a capture screen (app/loads/<name>/load.json)

Added within v1 (capability loads). How a file is read into the table of one capture screen. This file only declares: previewing it writes nothing and running it is one transaction (loads.yaml). The type of each column is the type of its target field. Conversion is strict: without a declared format only what is unambiguous gets in (1234.56, -500, ISO yyyy-mm-dd dates, native Excel dates, yes/no words); everything else is a rejection that names what to declare. Reference load:<id>.

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `load`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`).
- `title` (obligatoria): `localizedTitle` (ver `reference/common`).
- `description` (opcional): `localizedDescription` (ver `reference/common`).
- `source` (obligatoria): `loadSource` (abajo).
- `format` (opcional): `format` (abajo).
- `target` (obligatoria): objeto. Where the rows go.
  - `screen` (obligatoria): `atomId` (ver `reference/common`). A capture screen of the app (engine checks: rule unknown_reference if it does not exist, load_target_not_capture if it has its own view). For a table that people do not see, use a screen with hidden: true.
  - `mode` (obligatoria): uno de `replace`, `accumulate`. replace: the table ends up with the rows of the file. accumulate: new rows are added and the ones already there by the key are updated; nothing else is touched.
  - `key` (opcional): lista de `fieldName` (ver `reference/common`), de 1 a 4 elementos, sin repetidos. Fields that identify a row, required by accumulate and ignored by replace. Each one must be the target of a column (engine check, rule load_key_not_mapped).
  - Cuando `mode` es `accumulate`:
    - debe traer `key`
- `columns` (obligatoria): lista de `column` (abajo), al menos 1 elementos. At most load_max_columns (app/limits.json, 30 by default; engine check, rule maxItems).
- `cleaning` (opcional): objeto. Rows left out before converting; load_max_rows (app/limits.json, 200000 by default) counts after this.
  - `drop_empty_rows` (opcional): true o false. Default false.
  - `drop_rows_with` (opcional): objeto. Rows whose cell in that file column is one of these values, without counting case or outer spaces (TOTAL, Subtotal).
    - `column` (obligatoria): `header` (abajo).
    - `values` (obligatoria): lista de texto, de 1 a 60 caracteres, de 1 a 20 elementos.
- `suggested_grants` (opcional): `suggestedGrants` (ver `reference/common`).

## Partes usadas arriba

### header

A header of the file, exactly as it is written there (outer spaces trimmed). texto, de 1 a 80 caracteres.

### filePattern

Name of the file inside app/data/ with its extension, where * stands for anything and case does not count. No folders. The newest match is read. texto, patrón `^[^/\\]{1,120}$`.

### sheet

XLSX only: the sheet by position from 1 or by its exact name. Default: the first one. entero, de 1 a 1000 o texto, de 1 a 120 caracteres.

### headerRow

Row of the headers, from 1 (default 1). If that row is empty, the next one with content. entero, de 1 a 50.

### loadSource

Which file, which sheet and in which row the headers are.

#### Propiedades

- `file_pattern` (obligatoria): `filePattern` (abajo).
- `sheet` (opcional): `sheet` (abajo).
- `header_row` (opcional): `headerRow` (abajo).

### csvFormat

#### Propiedades

- `delimiter` (opcional): texto, de 1 a 1 caracteres. One character, default a comma; never a quote or a line break (engine check, rule load_format_invalid).
- `encoding` (opcional): texto, de 1 a 40 caracteres. A WHATWG encoding label (utf-8, windows-1252, utf-16le...), default utf-8 (engine check, rule load_format_invalid).

### numberFormat

How numbers are written. decimal and thousands may not be the same character, counting decimal as . when absent (engine check, rule load_format_invalid).

#### Propiedades

- `decimal` (opcional): uno de `.`, `,`.
- `thousands` (opcional): uno de `.`, `,`, ` `, `'`, ``. Grouping character; the empty text means no grouping.
- `parentheses_negative` (opcional): true o false. (500.00) is -500.00. Default true.
- `trailing_sign` (opcional): true o false. 500- is -500. Default false.
- `percent` (opcional): true o false. 15% is 0.15. Default false.

### booleanFormat

Words added to the built-in ones (yes/no, si/no, true/false, 1/0...), without counting case. The same word may not be in both lists (engine check, rule load_format_invalid).

#### Propiedades

- `true_values` (opcional): `words` (abajo).
- `false_values` (opcional): `words` (abajo).

### words

lista de texto, de 1 a 40 caracteres, de 1 a 20 elementos.

### format

How the whole file is read. A column can differ.

#### Propiedades

- `csv` (opcional): `csvFormat` (abajo).
- `number` (opcional): `numberFormat` (abajo).
- `boolean` (opcional): `booleanFormat` (abajo).

### dateFormats

Date formats, tried in order. Tokens yyyy yy mm m mmm mmmm dd d hh h mi ss ap; any other character that is not a letter is literal (dd-mmm-yyyy reads 04-mar-2026). mm is the month and mi the minutes; yy is 1950 to 2049; excel reads the serial number of Excel. A pattern needs year, month and day, names each part once, and ap, mi or ss need an hour (engine check, rule load_date_pattern_invalid). lista de texto, de 1 a 40 caracteres, de 1 a 6 elementos.

### column

#### Propiedades

- `from` (obligatoria): `header` (abajo).
- `to` (obligatoria): `fieldName` (ver `reference/common`). A field of the target screen (engine checks: rule load_field_unknown; load_field_not_loadable for a multi_relation, which is not a column; attachment_person_only for a field of files, which only a person uploads; load_column_repeated when two columns name the same field). A relation receives the id of the related record as a whole number.
- `required` (opcional): true o false. An empty cell rejects its row. Default false; the field's own rules apply anyway.
- `formats` (opcional): `dateFormats` (abajo).
- `number` (opcional): `numberFormat` (abajo).
- `boolean` (opcional): `booleanFormat` (abajo).
