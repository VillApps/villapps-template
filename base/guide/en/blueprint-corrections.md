# Doubts and corrections

How to attend what the owner corrected on the map and the doubts you left. It belongs to `blueprint.md`, which has the
batch; corrections arrive in `correcciones` of the `summary` and are attended with a `write`.

## What arrives

On the map the person renames a process or a part, moves a process to another area, or leaves a note on a process or a
part. Renaming and moving are already done (look at it with `view`); the note is theirs, in their words. Each arrives in
`correcciones` of the summary with its id (`co-…`), what it is about (`sobre`) and its `tipo`. In «Your ideas» the owner
also moves an idea to another process or places an unplaced one; both arrive as corrections (`mover_proceso`,
`acomodar`) and you attend them like the others.

In the diagram of a process the owner also adds, joins, renames, labels or removes figures; each diagram with something
to attend arrives as one line (`tipo: diagrama`, with what they did), and you attend it like the others, without redoing
what they arranged.

## Attending them

Attend the corrections first and then the doubts (the `duda` of each part; when the person clears one up, note what you
learned and set `"duda":null`). Do not undo what the person corrected: do what the note asks or adjust what depends on
their change, and list the ids you resolved in `attends`. `attends` may go without `changes`:

```text
{"action":"write","message":"Attending your deposit note","attends":["co-2b4n6m8p"]}
```

A correction that does not exist or is already attended is rejected. The `message` stays as its answer. You cannot write a
correction or a position of the person.
