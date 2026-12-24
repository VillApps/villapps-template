# The limits of the app

How much the app reads, stores and takes is the app's decision: it declares it in `app/limits.json`, and you can change
it when the person needs it. What you do not declare keeps its usual value.

```json file=app/limits.json
{
  "query_timeout_ms": 210000,
  "query_max_rows": 50000,
  "query_max_bytes": 33554432,
  "batch_max_operations": 500,
  "action_timeout_seconds": 1800,
  "scheduled_timeout_seconds": 3600,
  "memory_mib": 128,
  "file_max_bytes": 4294967296,
  "read_file_max_bytes": 12582912,
  "concurrency": 2
}
```

This one allows queries of over 10,000 rows and files of 4 GiB. It is saved and applies to the next read or run,
without restarting or approving the actions again. Raise only what the task needs: more rows or more memory take
longer, and that computer pays for them.

## What can be declared

Sizes are in bytes, as a whole number (1 MiB is 1048576). No key is required.

| Key | Without it | What it measures |
|---|---|---|
| `query_max_rows` | 10,000 | rows of a query |
| `query_max_bytes` | 8 MiB | size of a query's result |
| `query_timeout_ms` | 5000 | milliseconds of a query |
| `read_max_queries` | 32 | queries in one read |
| `list_max_limit` | 500 | records per page of a list |
| `filter_max_conditions` | 50 | conditions of a filter |
| `print_max_records` | 500 | records printed together |
| `report_max_rows` | 5000 | rows or categories a piece of a report shows (its `limit`) |
| `export_max_bytes` | 64 MiB | size of the exported file |
| `export_max_columns` | 200 | columns asked for when exporting a list |
| `export_timeout_seconds` | 60 | seconds to read what is exported, and as many to finish the file |
| `batch_max_operations` | 100 | operations of a batch |
| `batch_max_bytes` | 4 MiB | size of a batch the page sends |
| `load_max_rows` | 200,000 | rows of a load, after the cleaning |
| `load_max_columns` | 30 | columns a load names |
| `load_max_bytes` | 256 MiB | size of a load's file |
| `file_max_bytes` | 2047 MiB | size of an attached file (a `file` field without it: 10 MiB) |
| `pending_uploads_per_person` | 50 | files uploaded and not saved, per person |
| `pending_upload_hours` | 24 | hours those files are kept |
| `action_timeout_seconds` | 120 | seconds of an action someone starts (without it, it takes 60) |
| `scheduled_timeout_seconds` | 3600 | seconds of a scheduled action (without it, it takes 600) |
| `memory_mib` | 64 | memory of each run, with its external program |
| `concurrency` | 4 | runs of the app at once |
| `action_concurrency` | 1 | runs of one action at once |
| `action_max_queued` | 100 | runs waiting per action |
| `action_kept_runs` | 200 | runs kept per action |
| `action_log_max_lines` | 199 | log lines of a run |
| `action_input_max_bytes` | 64 KiB | size of an action's input |
| `action_output_max_bytes` | 1 MiB | size of an action's result |
| `action_max_records` | 1000 | records chosen for a run |
| `action_message_max_bytes` | 16 MiB | what an action sends the engine at once (a batch of its own) |
| `change_max_records` | 2000 | records of one save an action gets in `ctx.event`; with more, only the count |
| `change_max_bytes` | 4 MiB | size of those records |
| `read_file_max_bytes` | 10 MiB | file an action reads whole |
| `http_response_max_bytes` | 10 MiB | answer of `ctx.http` |
| `definition_max_bytes` | 1 MiB | each definition file: `function.json`, `main.js`, a `.sql` |

The maximum of each is that of the technology underneath (`base/schemas/limits.schema.json`), not a decision about your app.

## See the value that applies

- `limits` in the details of the app: the operation `getAppDetails` of the tool `operate`. It has what was asked
  (`requested`), what applies (`effective`), what the machine lowered (`limited_by`) and the errors of the file.
- A badly written file is not applied: the last valid one stays, and `npm run check` and the notices of the app say which
  field to correct.
- A cut result says so (`truncated`): do not draw totals from it.

## Who raises the machine's part

Each computer has its own maximum per key. If it is lower than what the app asks, that one applies and the app says so
(`limited_by_machine`) with what was asked, what applies, the key and the full path of the file that changes it. That
file, `data/limits.json`, belongs to that computer, uses the same names and does not travel with the app. Tell the person
which key to raise, to how much and in which file: there it goes up for every app of that computer, and it can take up to
30 seconds to apply. From another computer the notice leaves the path out. Without that file, a run can ask for up
to half of the computer's memory, and each answer, batch or message the engine holds whole in memory, for up to a
sixteenth.

Keys, sessions, permissions and the approval of actions are not limits: they are not opened here.
