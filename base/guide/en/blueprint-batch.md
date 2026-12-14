# The blueprint and its batch

What the blueprint is, how to show it without interrogating, and the whole `write` batch: its keys, its answer, a big
first map and the project's goal. It belongs to `blueprint.md`.

## The map

The `blueprint` tool keeps what the person tells you about their business as a map: areas, processes in each area and
the parts of each process (ideas, functions, pending items), each with its state. The person sees it drawn on the engine
screen «Your project» (the sidebar button of the same name) and corrects it there; their own words and the ideas that
came from them are in «Your ideas»; any conversation, with any AI, picks the project up from that map. They see how each
process is going in the «Progress» tab of «Your project»: if they ask, answer in one line and point them there. Only the
person sees the map: you read and write it through the tool, you never draw it. Noting is not building: it works in
works and in production, and it changes nothing in the app.

**Show, do not interrogate.** Note what they tell you before you build, as you understood it, in one `write` call, and
tell them in one line to look at «Your project». Do not recite the map to them and do not open a questionnaire. What you
did not understand goes in the `duda` of the part, not in the chat: they answer it on the map.

Read `pick-up.md` at the start of every conversation: the summary, the empty blueprint, noting what was done and the
`view` reading.

## A batch and its references (`new`)

`write` takes `message`, `changes` and, when needed, `attends` and `confirm`. The tool is bound to the app: there is no
project name to send.

- `message`: one line of 1 to 120 letters, in the person's language, saying what you noted. The history shows it.
- `changes`: each carries `kind` (`proyecto`, `area`, `proceso`, `parte` or `dicho`; `figura` and `linea` are in
  `blueprint-diagram.md`) and, except for the project, exactly one of `id` (it exists) or `new` (it is created). Up to
  500 per batch.
- `new`: your own label, 1 to 40 letters, unique in the batch and not shaped like an id. The other changes of the same
  batch cite it wherever an id goes (`area`, `proceso`, `madre` and the links), in any order. It lives only in that batch.
- Only the keys you send change; `null` empties an optional one; a list (`participan`, `desencadena`, `toca`, `piezas`)
  is replaced whole.
- All or nothing: if one change fails, nothing is written and the answer names every failure (`changes[2].titulo: …`)
  with `guide: "blueprint#<section>"`, the section that explains it (`blueprint.md` lists under «More» the page that holds
  each section). Fix only that and send the whole batch again.

A minimal batch:

```text
{"action":"write","message":"Noting the deposit idea",
 "changes":[
  {"kind":"dicho","new":"said","texto":"I want to charge a deposit when someone orders"},
  {"kind":"area","new":"counter","nombre":"Counter"},
  {"kind":"proceso","new":"order","nombre":"Take an order","area":"counter"},
  {"kind":"parte","new":"deposit","titulo":"Charge a deposit","proceso":"order","dicho":"said","dijo":"charge a deposit"}]}
```

On success it answers `written: true`, `batch` (its number, also the new version of the blueprint), `ids` (each `new`
label with its new id) and `attended`. Keep the ids: the next batch cites them by id (`ar-…`, `pr-…`, `pa-…`, `di-…`).

**A big first map is split into batches**: first areas and processes with their links; then the parts, one batch per
area (about 30 or 40 changes each), citing by id what earlier batches created.

Write the names, titles and notes in the person's language; the keys, ids and states (`analisis`, …) stay as they are.

## The project

The project carries a goal in one sentence (up to 140 letters). Its change has neither `id` nor `new`, and `null` erases
the goal: `{"kind":"proyecto","meta":"Stop keeping orders on paper"}`.
