# The project's blueprint

The `blueprint` tool keeps what the person tells you about their business as a map: areas, processes in each area and
the parts of each process (ideas, functions, pending items), each with its state. The person sees it drawn on the engine
screen «Your project» (the sidebar button of the same name) and corrects it there; their own words and the ideas that came from them are in «Your ideas»; any conversation, with any AI, picks
the project up from that map. They see how each process is going in the «Progress» tab of «Your project»: if they ask, answer in one line and point them there. Only the person sees the map: you read and write it through the tool, you never draw it.
Noting is not building: it works in works and in production, and it changes nothing in the app.

**Show, do not interrogate.** Note what they tell you before you build, as you understood it, in one `write` call, and
tell them in one line to look at «Your project». Do not recite the map to them and do not open a questionnaire. What you
did not understand goes in the `duda` of the part, not in the chat: they answer it on the map.

<a id="pick-up"></a>
## Picking the project up

Read `pick-up.md` at the start of every conversation: the summary, the empty blueprint, noting what was done and
the `view` reading. This page is the reference of the batch.

- **When you note or work out how a process works, draw its diagram** (`figura` and `linea` changes, see The diagram of a process), and read it with `view` before you change it.

<a id="batch"></a>
## A batch and its references (`new`)

`write` takes `message`, `changes` and, when needed, `attends` and `confirm`. The tool is bound to the app: there is no
project name to send.

- `message`: one line of 1 to 120 letters, in the person's language, saying what you noted. The history shows it.
- `changes`: each carries `kind` (`proyecto`, `area`, `proceso`, `parte` or `dicho`) and, except for the project, exactly one of
  `id` (it exists) or `new` (it is created). Up to 500 per batch.
- `new`: your own label, 1 to 40 letters, unique in the batch and not shaped like an id. The other changes of the same
  batch cite it wherever an id goes (`area`, `proceso`, `madre` and the links), in any order. It lives only in that batch.
- Only the keys you send change; `null` empties an optional one; a list (`participan`, `desencadena`, `toca`, `piezas`)
  is replaced whole.
- All or nothing: if one change fails, nothing is written and the answer names every failure (`changes[2].titulo: …`)
  with `guide: "blueprint#<section>"`, the section of this page that explains it. Fix only that and send the whole batch
  again.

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

<a id="project"></a>
## The project

The project carries a goal in one sentence (up to 140 letters). Its change has neither `id` nor `new`, and `null` erases
the goal: `{"kind":"proyecto","meta":"Stop keeping orders on paper"}`.

<a id="areas"></a>
## Areas

An area groups the processes of one part of the business, by who does the work or where (Counter, Kitchen), not by
systems. Few areas.

- `nombre`: up to 40 letters, one line. Required when it is created.
- `gente`: the people or posts who work there, as the person names them (up to 12, up to 40 letters each).
- `orden`: an integer from 0 to 100000; without it, it goes last.

Removing an area: its change goes alone, with no other keys, and the area must have no processes at the end of the batch
(move them first, in the same batch): `{"kind":"area","id":"ar-7h2k9m4q","remove":true}`.

Nothing else is deleted: what no longer goes is suspended or rejected (see States).

<a id="processes"></a>
## Processes

A process is something done in the business from start to end: take an order, plan what to bake, charge the deposit.
Name it with a verb, as the person would say it. What has its own task is another process, linked to the one it belongs
to, not a part of it.

- `nombre`: up to 40 letters, one line. Required when it is created.
- `area`: the area where it lives (id or `new` label). Required when it is created.
- `meta`: what it is for, one sentence of up to 140 letters.
- `participan`: who takes part (up to 12 people or posts).
- `antes`: how it was done before the app, in their words (up to 280).
- `cambia_segun_caso`: `true` if it is not the same every time; the map marks it.
- `categoria`: a free, optional label (up to 40).
- `orden`: an integer from 0 to 100000; without it, it goes last in its area.
- `desencadena`, `parte_de` and `alternativa_a`: links between processes, below.

Its state is never noted: it is derived from its parts and its direct subprocesses (see States). To change one that
exists, send its `id` and only what changes.

```text
{"kind":"proceso","id":"pr-3k9d0a2b","antes":"Orders were written in a notebook","categoria":null}
```

**Links between processes**, each with the id or the `new` label of another process of the batch:

- `desencadena`: the list of processes this one starts («Take an order» starts «Plan what to bake»). No repeats, never
  itself.
- `parte_de`: it is a subprocess of another (charging the deposit is part of taking an order). One only, no cycles;
  `null` makes it independent.
- `alternativa_a`: one or the other is done (ordering by message is an alternative to ordering at the counter). Note it
  on one of the two. Never itself.

Lists are replaced whole: to add to `desencadena`, send the full list with the new one; `[]` empties it. A rejection
names the element (`changes[4].desencadena[1]`).

<a id="parts"></a>
## Parts

A part is an idea, a function or a pending item inside a process: what is going to be built or decided. One per idea; if
the person mixes several in one sentence, separate them.

- `titulo`: up to 40 letters, one line. Required when it is created.
- `para_que`: what they want it for, one sentence of up to 140.
- `lista_cuando`: when it is done, one sentence of up to 140.
- `proceso`: its process (id or label). If you do not know which, leave it out: it is left «unplaced» and the person sees
  it apart (read them with `view` and `process: "sin_acomodar"`; when you know the process, note it with the part's `id`).
- `madre`: another part this one is a step of. No cycles.
- `toca`: other processes it also affects (up to 10, not its own).
- `duda`: what you did not understand, one line of up to 140 letters: `"duda":"How many orders fit in an hour?"`. The map
  marks it and the person answers when they want. When they clear it up, note what you learned and set `"duda":null`.
- `dicho` and `dijo`: what the person said that this idea came from (see «What the person said»). `dicho` is a key of
  the change, not a field of the part; `dijo` is the literal piece of its text, letter by letter (up to 600 characters).
- `piezas`, `estado` and `razon`: their sections.
- `orden`: an integer from 0 to 100000; without it, it goes last in its process.

A new part is born in `analisis`.

```text
{"kind":"parte","new":"dates","titulo":"See which dates are full","proceso":"pr-3k9d0a2b","duda":"How many fit per hour?"}
```

<a id="said"></a>
## What the person said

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

All or nothing, and the rejection names the field:

- `changes[i].dijo`: the piece does not appear literally in the `texto` (or the part was linked with no `dijo`), or it
  overlaps another idea's. Copy the exact piece of the message, or choose another fragment for one of the two.
- `changes[i].dicho`: a new part with `dijo` and no `dicho`; or more than 40 ideas in one `dicho`.
- `changes[i].texto`: a new `dicho` with no idea, or an edited `texto` that leaves a piece not appearing (fix its
  `dijo` too, in the same batch).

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

<a id="states"></a>
## States

A part walks through five states, in this order:

- `analisis`: being understood (it is born there).
- `acordado`: the person said yes to what will be done.
- `construyendo`: you are declaring its screens, loads or modules.
- `probando`: it is installed and the person is trying it.
- `funcionando`: the person says it already works for them.

Off the path: `suspendido` (for later) and `rechazado` (it will not go). Both require `razon`, one line of up to 140;
going back to a state on the path clears them, and `razon` with a state on the path is rejected.

```text
{"kind":"parte","id":"pa-5t6y7u8i","estado":"suspendido","razon":"Orders first"}
```

**«Funcionando» is the person's to say.** A batch that moves a part to `funcionando` without `confirm` writes nothing,
nor the rest of the batch: it answers `needs_yes` (ids and titles), `confirm` (a seal) and `how`. So note everything else
first; then ask the person, with those titles, and with their yes send that step alone, in its own call, with `confirm`
equal to the value of the answer. If something changed in between, nothing is applied and a new summary comes back with
`seal_mismatch: true`.

A process is in the most backward state of its parts and of its direct subprocesses (each counts as one more part) that
have left `analisis`; in `analisis` if none has; suspended and rejected ones do not count. Only a whole process is noted
off the path: `estado` `suspendido` or `rechazado` with its `razon`; `estado: null` returns it to the state of its parts.

<a id="pieces"></a>
## Pieces that make a part

When you install a screen, a load or a module for a part, name it in the `piezas` of that part, so whoever picks the
project up knows which piece belongs to which idea.

```text
{"kind":"parte","id":"pa-1q2w3e4r","estado":"probando","piezas":[{"clase":"pantalla","id":"orders"}]}
```

- `clase`: `pantalla` (a screen), `ingesta` (a load) or `modulo` (any other atom); `id`: the one of the piece in the app.
  Up to 20 per part.
- Only pieces already installed are added: note it after installing it. One removed later stays in the list and blocks
  nothing.
- The list is replaced whole: send the ones it had plus the new one.

The summary brings `piezas_sin_parte`: what is installed and no part names.

<a id="diagram"></a>
## The diagram of a process

Each process carries its diagram: how it is done, drawn with figures and lines. The person sees it on «Your project»,
arranges it and corrects it there. When you note or work out how a process works, draw it; before you change one, read
it (`view` with its `process`). They are two more kinds of change in the same batch: `figura` and `linea`.

Four classes of figure (`clase`, which does not change afterwards):

- `persona`: who does or receives something (the customer, whoever takes the order).
- `paso`: something that is done.
- `decision`: a question with two exits («Is there room that day?»).
- `fuente`: where the data comes from or goes to (a spreadsheet); its `detalle` (up to 40 letters) says what it is.

`figura`: `proceso` (id or `new` label), `clase` and `nombre` (up to 40 letters, one line) are required when it is
created; `proceso` and `clase` are given only then. A `paso` or a `decision` is bound to a part of that process with
`parte` (`pa-…`), and a `paso` to a direct subprocess with `subproceso` (`pr-…`), never to both: the figure takes the
state of what it is bound to. Several figures may be bound to the same thing and two may share a name.

`linea`: `de` and `a`, ids or `new` labels of figures of the same process (only when it is created), and `rotulo` (up to
30 letters), only on an arrow. The pair gives the class and VillApps always stores it the same way round:

- `paso` or `decision` with `paso` or `decision`: an arrow.
- `persona` with `paso` or `decision`: a plain line (the person is `de`).
- `paso` or `decision` with `fuente`: a dotted line (the source is `a`).
- Any other pair, a figure with itself or a repeated line is rejected; two arrows in opposite directions are not.

«Desencadena» is not drawn: it comes out of the links of the process (see Processes). An arrow reaches it with `a` equal
to the `pr-…` id of the process it starts, which this process must start; if it stops starting it, those arrows go away
by themselves.

```text
{"action":"write","message":"How an order is taken","changes":[
 {"kind":"figura","new":"f1","proceso":"pr-3k9d0a2b","clase":"persona","nombre":"Whoever takes the order"},
 {"kind":"figura","new":"f2","proceso":"pr-3k9d0a2b","clase":"paso","nombre":"Register the order","parte":"pa-7c1m4x9q"},
 {"kind":"figura","new":"f3","proceso":"pr-3k9d0a2b","clase":"decision","nombre":"Is there room that day?"},
 {"kind":"figura","new":"f4","proceso":"pr-3k9d0a2b","clase":"fuente","nombre":"Orders","detalle":"Spreadsheet"},
 {"kind":"linea","new":"l1","de":"f1","a":"f2"},
 {"kind":"linea","new":"l2","de":"f2","a":"f3"},
 {"kind":"linea","new":"l3","de":"f3","a":"f4"}]}
```

To change a figure you send its `nombre`, `detalle`, `parte` and `subproceso`; of a line, its `rotulo`. For another
class or other ends, remove it and create it again: `{"kind":"figura","id":"fi-4w8q2n6c","remove":true}` takes its lines
with it; if a part or a subprocess stops belonging to the process, its figures are left unbound. Up to 60 figures and
120 lines per process. You never give a position: the place of each figure is the owner's, so do not remove or redo
what they arranged.

All or nothing: the rejection names `changes[i].de`, `.a`, `.parte`, `.subproceso`, `.rotulo`, `.detalle` or `.new` (the
limit) with the cause; fix that and send the whole batch again. You read it with `view` and `process`: its parts, then
its `figuras` and its `lineas`, by pages (`next_cursor`); the first page says how many there are in `diagrama`.

<a id="corrections"></a>
## Doubts and corrections

On the map the person renames a process or a part, moves a process to another area, or leaves a note on a process or a
part. Renaming and moving are already done (look at it with `view`); the note is theirs, in their words. Each arrives in
`correcciones` of the summary with its id (`co-…`), what it is about (`sobre`) and its `tipo`. In «Your ideas» the owner also
moves an idea to another process or places an unplaced one; both arrive as corrections (`mover_proceso`, `acomodar`) and
you attend them like the others.

In the diagram of a process the owner also adds, joins, renames, labels or removes figures; each diagram with something to attend arrives as one line (`tipo: diagrama`, with what they did), and you attend it like the others, without redoing what they arranged.

Attend the corrections first and then the doubts. Do not undo what the person corrected: do what the note asks or adjust
what depends on their change, and list the ids you resolved in `attends`. `attends` may go without `changes`:

```text
{"action":"write","message":"Attending your deposit note","attends":["co-2b4n6m8p"]}
```

A correction that does not exist or is already attended is rejected. The `message` stays as its answer. You cannot write a
correction or a position of the person.

<a id="history"></a>
## History and «what changed»

`action: "history"` says what changed, when and by whom:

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
