# What a run of a load does

What a run guarantees, whose permissions it uses and which settings win; part of `load.md`.

A run tries the file and, when the target screen lets people create, edit or delete, waits as `awaiting_confirmation`
until the person confirms it on the engine's Loads screen; you cannot confirm it (`load.md`).

- **All or nothing, and the good rows enter.** One transaction. Bad rows stay out, listed with their row, column, value
  and reason. A file with no rows, or with every row bad, changes nothing (`load_file_empty`, `load_no_rows_entered`).
- **What is frozen is not touched.** A row with the key of a frozen record is rejected (`record_frozen`), and a replace
  that would remove one does not enter.
- **One run at a time per screen**, waiting included. While it enters, others read that table but do not write it. Every
  run is kept with who, file, counts and state, and leaves one entry in the activity log. A done run is one saved change:
  one notice, and one run of each action that listens (`function-on-save.md`; `replace` is the event `reload`). It is not undone
  record by record (`undo_call_unknown`).
- **Whose permissions.** Whoever runs it needs the load (`load:app.price_list`) granted and, on the target screen, create
  and delete (replace) or create and edit (accumulate), no denied field among its columns and no row rule on that screen.
  `missing` in `list` names what you lack: ask the person for it (`permissions.md`).
- **This machine's settings.** The owner or an administrator may correct there how their file is written (headings, sheet,
  formats) without touching `load.json`, and try it before saving. Those settings win, on that machine only.

A view of your own can do the same with `useLoads()` and `useLoadRun()` from `@villapps/base`; the base already brings
the Loads page, so it is rarely needed. `<PanelButton panel="loads">` asks the engine to open its screen, where the person
confirms.
