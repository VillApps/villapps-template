# When a load is refused

Each rule with which a load is refused, and its fix; part of `load.md`.

A load is `app/loads/<name>/load.json`; `npm run check` checks the file, and the engine's `loads` tool previews
(`preview`) and runs (`run`) it (`load.md`).

`npm run check` says what is wrong in the file:

| Rule | Fix |
|---|---|
| `unknown_reference` | `target.screen` does not exist |
| `load_target_not_capture` | the target has its own view: use a capture screen |
| `load_field_unknown`, `load_field_not_loadable` | `to` is not a field of that screen, or is a `multi_relation` |
| `load_column_repeated` | two columns go to the same field |
| `load_key_not_mapped` | a field of `key` has no column |
| `load_format_invalid` | the same character for `decimal` and `thousands`, a word in both yes and no, a delimiter or encoding that does not exist |
| `load_date_pattern_invalid` | a date pattern needs year, month and day; `mm` is the month and `mi` the minutes |

A preview answers these as an error; a run, as the `reason` why nothing entered:

| Rule | Fix |
|---|---|
| `load_file_not_found` | no file in `app/data/` matches: correct `file_pattern` or ask for the file |
| `load_folder_too_large` | over 10,000 files in `app/data/`: ask the person to clear it |
| `load_header_missing`, `load_no_header` | correct `from` or `header_row`; the error lists the headings it has |
| `load_sheet_not_found` | correct `sheet`; the error lists the sheets |
| `load_single_column` | declare `format.csv.delimiter` |
| `load_encoding_mismatch`, `load_encoding_unknown` | declare `format.csv.encoding` |
| `load_stray_quote`, `load_unclosed_quote` | the file is badly quoted at that row: ask for it again |
| `load_file_encrypted`, `load_file_corrupt`, `load_file_unsupported` | ask for it without a password, saved again as `.xlsx` or `.csv` |
| `load_file_too_large`, `load_too_many_rows`, `load_reader_died`, `load_reader_timeout` | too big to read: split the file |
| `load_key_not_unique` | two records already share that key: choose another key or ask the person to fix them |
| `record_referenced` | replace would remove records others point to: accumulate |
| `record_frozen`, `record_kept_reference` | replace would remove frozen records, or ones a frozen or retired record points at: accumulate |
| `read_log_unavailable` | the activity log could not be written: nothing entered, try later |
| `load_table_busy`, `load_file_changed`, `load_reader_busy`, `load_counts_changed` | run it again |
| `load_run_in_progress` | another run of that screen is under way or waits for the person |
| `denied`, `load_row_scope` | a permission is missing: the error names it |

The common reasons of one row: `number_not_declared` and `number_ambiguous` (declare `number`), `date_not_declared` and
`date_mismatch` (declare `formats`), `not_a_boolean` (declare `boolean`), `one_of` (not an option of the field),
`required`, `load_key_rounded` (a key with more decimals than its field), `load_row_too_large` (over 4 MiB in its columns)
and `load_fields_mismatch` (the row has more or fewer cells than the headings).
