# Areas, processes and parts

The fields and links of the areas, processes and parts of the blueprint. It belongs to `blueprint.md`, which has the
batch: each change goes inside `changes` of a `write`, with `kind` and one of `id` (it exists) or `new` (your label, to
create it); only the keys you send change and `null` empties an optional one.

## Areas

An area groups the processes of one part of the business, by who does the work or where (Counter, Kitchen), not by
systems. Few areas.

- `nombre`: up to 40 letters, one line. Required when it is created.
- `gente`: the people or posts who work there, as the person names them (up to 12, up to 40 letters each).
- `orden`: an integer from 0 to 100000; without it, it goes last.

Removing an area: its change goes alone, with no other keys, and the area must have no processes at the end of the batch
(move them first, in the same batch): `{"kind":"area","id":"ar-7h2k9m4q","remove":true}`.

Nothing else is deleted: what no longer goes is suspended or rejected (`blueprint-states.md`).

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

Its state is never noted: it is derived from its parts and its direct subprocesses (`blueprint-states.md`). To change one
that exists, send its `id` and only what changes.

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
- `dicho` and `dijo`: what the person said that this idea came from (`blueprint-said.md`). `dicho` is a key of the
  change, not a field of the part; `dijo` is the literal piece of its text, letter by letter (up to 600 characters).
- `piezas` (`blueprint.md`), `estado` and `razon` (`blueprint-states.md`).
- `orden`: an integer from 0 to 100000; without it, it goes last in its process.

A new part is born in `analisis`.

```text
{"kind":"parte","new":"dates","titulo":"See which dates are full","proceso":"pr-3k9d0a2b","duda":"How many fit per hour?"}
```
