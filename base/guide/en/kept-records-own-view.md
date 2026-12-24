# Kept records in an own view

What an own view uses from `@villapps/base` to show a frozen record, its corrections and to print. It belongs to
`kept-records.md`, where a screen declares `keeping` (`freeze`, `delete: "retire"`, `retain`, `log`).

## In an own view

From `@villapps/base`:

- `getRecord` and the writes answer with the record and, only when it is frozen, `keeping` (`frozen_at`,
  `retain_until`) next to it. `<FrozenNotice entry keeping />` says why it is locked and
  `<Corrections entry recordId />` lists its corrections and lets add one (`entry` is the atom of its screen).
- `keepingRule(error)` gives the rule of a refusal (`record_frozen`, `record_retired`, `record_kept_reference`,
  `read_log_unavailable`) or `null`.
- `usePrintRecords()` gives `print(screen, ids)` (up to 500 records; change it in `limits.md`), `sheet`, which the view renders anywhere, `busy`,
  `error` and `notice`: it asks the engine for what to print, the engine notes it, and what prints is what it answered.
  Print a screen with `log: ["print"]` only that way. Show what did not come out with `<EngineErrorNotice error />`, and
  `notice` (the person closed the dialog) as a notice. The AI cannot print.
- In the window of the app, the window opens the print, and besides viewing it asks for `action:<screen>.export`
  (`export.md`): without that permission `print` says so and neither asks for nor notes anything. Do not call
  `window.print()`, which does not print there. In a browser (`npm run dev` outside VillApps) it is used, and viewing is enough.
- Exporting counts as reading: on a screen with `log: ["read"]` each record of the file leaves its entry.
- The sheet waits up to 10 s for its cells to finish. An own `Cell.tsx` that loads data carries the attribute
  `data-loading` on what it draws while loading and, if it could not, throws the error when drawing: it comes out as
  “!”, and the sheet and the screen say how many values are missing.
