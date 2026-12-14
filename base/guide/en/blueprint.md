# The project's blueprint

How to note, with the `blueprint` tool, what the person tells you and what you build, so that any conversation, with
any AI, picks the project up. The person sees it on «Your project» and corrects it there. Noting builds nothing.

<a id="pick-up"></a>
## At the start and after each change

1. **At the start**, call `blueprint` with `action: "summary"`; `pick-up.md` says what it gives.
2. **After each change**, and before you close a piece, send one `write` batch that notes what was done and what
   follows:

```text
{"action":"write","message":"Orders screen installed; next, the deposit",
 "changes":[
  {"kind":"parte","id":"pa-1q2w3e4r","estado":"probando","piezas":[{"clase":"pantalla","id":"app.orders"}]},
  {"kind":"parte","new":"deposit","titulo":"Charge a deposit","proceso":"pr-3k9d0a2b"}]}
```

<a id="batch"></a>
- `message`: one line of 1 to 120 letters, in the person's language. Each change carries `kind` (`proyecto`, `area`,
  `proceso`, `parte`, `dicho`, `figura` or `linea`) and, except `proyecto`, exactly one of `id` (it exists) or `new` (it
  is created). Only the keys you send change.
- **`new` is your own label** (1 to 40 letters, unique in the batch, not shaped like an id): the other changes of the
  same batch cite it wherever an id goes. It lives only in that batch; the next one cites the id the answer gave it.
- All or nothing: a rejection names `changes[i].<field>` and `guide: "blueprint#<section>"`. The section is below or in
  the page its line under «More» names. Fix only that and send the whole batch again.

<a id="pieces"></a>
## Pieces that make a part

`piezas` names the app atoms that make a part, so whoever picks the project up knows which piece is which idea.

- `clase`: `pantalla` (a screen), `ingesta` (a load) or `modulo` (any other atom: a query, a menu, a tool, an action
  with code, a field type, an AI step, a source, an entry). A field or an action of a screen is not a piece.
- `id`: **the atom's whole id, as its file's `id` says it**: `app.orders`, never `orders`.
- **Only an atom the engine already has**: write its file, check that `atoms` lists it, and only then name it. An atom
  that is only planned goes nowhere in `piezas`: note it as a part.
- Up to 20 per part. The list is replaced whole: send the ones it had plus the new one. One already listed is not
  checked again, so one removed later stays and blocks nothing.

Right: `{"clase":"pantalla","id":"app.orders"}`, `{"clase":"modulo","id":"app.late_orders"}`. Wrong:
`{"clase":"pantalla","id":"orders"}` is rejected at `changes[0].piezas[0]` with «the piece «pantalla:orders» is not
installed: name it only once it exists». The summary's `piezas_sin_parte` lists what is installed and no part names.

## More

- <a id="project"></a>`blueprint-batch.md` — the map, showing without interrogating, the answer, a big first map and the goal.
- <a id="areas"></a><a id="processes"></a><a id="parts"></a>`blueprint-map.md` — fields and links of areas,
  processes and parts.
- <a id="said"></a>`blueprint-said.md` — noting what the person said and the piece each idea came from.
- <a id="states"></a>`blueprint-states.md` — the states of a part and a process, and the person's yes to «funcionando».
- <a id="diagram"></a>`blueprint-diagram.md` — drawing the diagram of a process.
- <a id="corrections"></a>`blueprint-corrections.md` — doubts and the owner's corrections.
- <a id="history"></a>`blueprint-history.md` — what changed, when and who.
