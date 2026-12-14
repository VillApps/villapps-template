# History and «what changed»

How to tell what changed in the blueprint, when and by whom. It belongs to `blueprint.md`.

## Reading the history

`action: "history"` of the `blueprint` tool says what changed, when and by whom:

```text
{"action":"history","part":"pa-5t6y7u8i","since":"2026-03-01"}
```

- With `part`, the history of that part; without it, that of the whole project.
- `since`: a date `YYYY-MM-DD` (or with time); only what came after.
- Each entry: `at`, `by` (`ai`, `owner` or `moved`), `name`, `message`, and `fields` (what changed, with `part`) or `items`
  (what it touched). Newest first.
- If there is `next_cursor`, call again with `cursor` equal to it.

Use it when they ask what changed or who did it, or when you pick the project up, to see what they touched. Tell it to
them in plain words.
