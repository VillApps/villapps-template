# Changes that would lose data

The engine never lets an edit to a file lose the person's data on its own. What happens depends on the change.

| You… | The engine… |
|---|---|
| add a field, a screen, an option, a column; widen a limit | applies it at once |
| tighten a rule (`required`, a smaller `max`, a `pattern`) | applies it to what is written from then on; existing records stay as they are |
| narrow a field's type (for example decimal to integer) | refuses the file (rule `type_change_narrows`) and keeps the last valid version: add a new field instead |
| remove a field or a screen **that holds data** | keeps it working, takes a copy at once and waits for the person to confirm |
| remove a field or a screen with no data | applies it at once |
| remove a field or a screen, or change a type, where `keeping` holds frozen or retired records | refuses the file (`kept-records.md`) |
| rename a field or a screen with `aliases` | keeps its column, its data and its permissions under the new name |

## Removing something that holds data

When a field with values (or a screen with records) disappears from its file, the engine:

1. takes a copy of what would be lost, at once;
2. keeps serving the field with its data, as if the file still had it;
3. lists a **pending change**, and the app shows the person a notice in words, for example “The field “Due date” was
   removed from “Tasks”: this change deletes 40 values; a copy is already saved. Nothing changes until you confirm.”,
   with a button that opens the engine's confirmation screen.

**You cannot confirm it**, and neither can the page: only the person, in the engine's own screen. Tell the person what
is waiting and why. Without their yes the field and its data stay. Putting the field back in the file withdraws the
change; if the person rejects it while the file still leaves the field out, the app keeps a `change_rejected` notice
until the file brings it back.

## Getting back what was already removed

What the person confirms is kept for 30 days in the app's trash. Getting it back takes two steps, one for each of you:

1. **You** declare it again as it was. `atoms` lists in `trash` what is still kept and what it lacks; with the `id` of
   its screen, each thing brings in `definition` how it was declared. Write it the same in its file and wait for the app
   to apply it.
2. **The person** restores it in the engine's "Trash" screen. Neither you nor the page can: tell them it is ready.

Restoring only fills what is empty: it does not overwrite what was written later or bring a deleted record back. It
comes back to the same name and type: another type is refused (`trash_type_changed`), and so is what the app does not
have (`trash_not_declared`).

## Renaming without losing anything

Keep the old name in `aliases`:

```json fragment=field
{ "name": "risk_level", "aliases": ["risk"], "label": { "en": "Risk", "es": "Riesgo" }, "type": "choice", "options": ["low", "medium", "high"] }
```

A screen is renamed the same way: its new `id` and the old one in its `aliases`. A table belongs to one screen; a
screen that takes over the table of another must name it in `aliases` (rule `table_owned_by_other_screen`).

Removing a load or a source deletes no record: a load's run that was waiting ends without entering, and the key of a
source is deleted (if it comes back, the owner connects it again). A **run** of a load does change records, and it is the
person who confirms it: `load.md`.

In code, `usePendingChanges()` from `@villapps/base` lists the pending changes the AI may see; the base already shows
the notice, so a view rarely needs it.
