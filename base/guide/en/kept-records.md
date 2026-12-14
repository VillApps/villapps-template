# Records that cannot be altered

"Once a note is closed, nobody may change it." "Nothing here may be deleted." "I need to know who read it." A capture
screen says so with `keeping`, and the app's database enforces it on every door: the app page, the AI, the API, the
full record screen, a batch and an action with code, also for the owner. Without `keeping` a screen works as always.

## 1. Declare it on the screen

```json file=app/screens/case_notes/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.case_notes",
  "title": { "en": "Case notes", "es": "Notas del caso" },
  "table": "case_notes",
  "fields": [
    { "name": "subject", "label": { "en": "Subject", "es": "Asunto" }, "type": "text", "required": true, "max": 120 },
    { "name": "body", "label": { "en": "Note", "es": "Nota" }, "type": "text", "max": 4000 },
    { "name": "state", "label": { "en": "State", "es": "Estado" }, "type": "choice", "options": ["open", "closed"], "default": "open", "required": true }
  ],
  "list": { "columns": ["subject", "state"], "search": ["subject"] },
  "keeping": {
    "freeze": { "field": "state", "values": ["closed"] },
    "delete": "retire",
    "retain": { "years": 5 },
    "log": ["read", "print"]
  }
}
```

Each key is optional, and at least one is needed:

- `freeze`: a record whose `field` (a `choice` of this screen) takes one of `values` (options of that field) is frozen
  from that instant. It is never edited, reopened or deleted again: there is no way back. The form shows it locked,
  with why.
  Its files (`file`, `photo`, …) are part of it: nobody adds, changes or removes them, and they stay until it is purged.
- `delete: "retire"`: deleting a record keeps its row and hides it from every list, query and role of the app. The
  Activity says “Retired”, the owner sees it on the engine's “Kept records” screen, and nobody edits it again.
- `retain`: how long a frozen or retired record is kept, in one unit (`days`, `months` or `years`), counted from when it
  froze (or from when it was retired, if it never froze). Without it, it is kept forever. When the time is over the
  engine lists it as overdue and does nothing else: only the owner purges, on “Kept records”, which asks them and shows
  afterwards who did it and when.
- `log`: what leaves an entry besides the writes. `read`: a record's values reaching a person, the AI or code (one
  entry per caller, way in and record every hour; opening one record, always; a query, one per query and hour). `print`:
  each print, and each time the window prints that screen or makes a PDF of it. If the entry cannot be written, nothing is delivered (rule `read_log_unavailable`). The owner sees them on
  “Kept records”, section “Reads and prints”.

**Reads, prints and purges do not show in the app's Activity**: the page acts with the AI's rights and the engine does
not hand them over. If the person asks who read or printed a record, or who purged, send them to “Kept records”, an
engine screen opened from the one of their app; you cannot read it for them.

**The terms are the person's.** The engine carries no rule of any country or trade: what freezes a record and how long
it is kept come from what the person tells you. Ask them; do not assume a term or a law.

## 2. It only tightens

While the screen holds frozen or retired records:

| You… | The engine… |
|---|---|
| add a field, another value to `freeze`, a longer `retain`, something to `log` | applies it |
| remove or loosen anything of `keeping` (a shorter `retain`, or a `retain` where there was none, counts) | refuses the file (rule `keeping_weakened`) and keeps the last valid version |
| remove the screen, any of its fields or an option that freezes, or change a field's type | refuses the file (rule `keeping_holds_records`), not even with the person's yes |
| rename the field that freezes with `aliases` | keeps freezing |
| declare that a value freezes when records already hold it | waits for the person's yes: confirming freezes them for good, with that instant |

**Until that yes arrives, or if the person rejects it, that value freezes nothing**: neither what already held it nor
new records that reach it, which are still edited and deleted. Do not tell them they are protected until they confirm.

With no frozen or retired records everything is edited freely: agree on the terms with the person before the first one.
Something of `log` may be removed then too, and the log tells the owner.

## 3. What is promised, and what is not

Tell the person both, in plain words:

- Promised: no door of the app changes or deletes a frozen or retired record, and the activity log is chained, so an
  entry altered or removed is **detected and told** to the owner. The app keeps working.
- Not promised: the owner of the computer can open its database by hand, outside the app; that is not prevented, it is
  noticed in the log. Someone who also rewrites the chain and what anchors it is not noticed.
- Not promised: a screenshot, a photo of the screen or a print made outside the app's button leave no entry. Nothing
  can prevent them.
- Not promised: that what was noted as a print came out on paper. It is noted when asked; if the window could not print
  or the person cancelled, the entry stays.
- A purge strikes the contents of that record out of the log; copies in notices, runs of actions and the trash go with
  their own times, and backups already made are not touched.
- Restoring a backup over an app that holds frozen or retired records warns how many would be lost and asks for a yes.

Entries of reads and prints are read only by whoever has full rights; the AI never reads them, through any door.

## More

- `kept-records-corrections.md` — a screen to correct a frozen record, and how the AI answers a `record_frozen` refusal.
- `kept-records-own-view.md` — frozen records, corrections and printing in an own view.
