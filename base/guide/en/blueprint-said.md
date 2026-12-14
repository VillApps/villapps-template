# What the person said

How to note the person's message whole and tie each idea to the piece of it it came from. It belongs to
`blueprint.md`, which has the batch: a `dicho` is one more change (`kind: "dicho"`) of a `write`, with its `new` label.

## The `dicho` and its pieces

A `dicho` is the person's message, whole and as said, with the date you note it. The ideas come out of it: each part
carries in `dijo` its piece, copied letter by letter from the text of the `dicho`, so the person sees in «Your ideas»
their words marked and where you placed each one. It is not a new tool: it is one more `dicho` change in the same batch.

- `texto`: the whole message, not summarized or corrected, with its line breaks (up to 4 000 letters). Required when it
  is created. A `dicho` takes no `remove`.
- `dicho` (of the part): the `new` label of the `dicho` in the batch or its id (`di-…`); `null` unlinks it. The date,
  the order and the list of ideas are set by the engine: never send them.
- `dijo` (of the part): a piece that appears as is in the `texto` of its `dicho`, with the same letters, capitals, signs
  and spaces. Each idea its own piece: two ideas cannot keep the same words.

A minimal batch:

```text
{"action":"write","message":"The weddings","changes":[
 {"kind":"dicho","new":"d1","texto":"for weddings I want something special, with a tasting first"},
 {"kind":"parte","new":"p1","titulo":"Tasting for weddings","proceso":"pr-3k9d0a2b","dicho":"d1","dijo":"with a tasting first"}]}
```

## Rejections

All or nothing, and the rejection names the field:

- `changes[i].dijo`: the piece does not appear literally in the `texto` (or the part was linked with no `dijo`), or it
  overlaps another idea's. Copy the exact piece of the message, or choose another fragment for one of the two.
- `changes[i].dicho`: a new part with `dijo` and no `dicho`; or more than 40 ideas in one `dicho`.
- `changes[i].texto`: a new `dicho` with no idea, or an edited `texto` that leaves a piece not appearing (fix its
  `dijo` too, in the same batch).

## When to note one

Note only a `dicho` that yields at least one idea; if the message has nothing to note, do not note it. A message of more
than 4 000 letters goes in consecutive `dicho` changes, in order, each with its ideas. Never summarize or correct the
text: it is what the person said. A part that already exists is also linked to a new `dicho` (its `id` and `dicho`), with
its literal `dijo` in that text.

A whole message as one `dicho` and each fragment in the `dijo` of its part, with `"dicho":"d1"`:

```text
{"action":"write","message":"First map","changes":[
 {"kind":"area","new":"counter","nombre":"Counter"},
 {"kind":"area","new":"kitchen","nombre":"Kitchen"},
 {"kind":"proceso","new":"take","nombre":"Take an order","area":"counter"},
 {"kind":"proceso","new":"bake","nombre":"Plan what to bake","area":"kitchen"},
 {"kind":"dicho","new":"d1","texto":"I want orders to stop getting lost, sometimes we book two for the same hour, and the kitchen to know what to bake without asking me, and customers ordering by message"},
 {"kind":"parte","new":"p1","titulo":"Register an order","proceso":"take","dicho":"d1","dijo":"I want orders to stop getting lost"},
 {"kind":"parte","new":"p2","titulo":"See which dates are full","proceso":"take","dicho":"d1","dijo":"sometimes we book two for the same hour","duda":"How many fit per hour?"},
 {"kind":"parte","new":"p3","titulo":"What to bake","proceso":"bake","dicho":"d1","dijo":"the kitchen to know what to bake without asking me"},
 {"kind":"parte","new":"p4","titulo":"Orders by message","dicho":"d1","dijo":"customers ordering by message"}]}
```
