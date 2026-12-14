# The diagram of a process

How to draw, read and change the diagram of a process with figures and lines. It belongs to `blueprint.md`, which has
the batch: `figura` and `linea` are two more kinds of change of a `write`, each with its `id` or its `new` label.

## Figures and lines

Each process carries its diagram: how it is done, drawn with figures and lines. The person sees it on «Your project»,
arranges it and corrects it there. **When you note or work out how a process works, draw it**; before you change one,
read it (`view` with its `process`).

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

«Desencadena» is not drawn: it comes out of the links of the process (`blueprint-map.md`). An arrow reaches it with `a`
equal to the `pr-…` id of the process it starts, which this process must start; if it stops starting it, those arrows go
away by themselves.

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

## Changing and reading it

To change a figure you send its `nombre`, `detalle`, `parte` and `subproceso`; of a line, its `rotulo`. For another
class or other ends, remove it and create it again: `{"kind":"figura","id":"fi-4w8q2n6c","remove":true}` takes its lines
with it; if a part or a subprocess stops belonging to the process, its figures are left unbound. Up to 60 figures and
120 lines per process. You never give a position: the place of each figure is the owner's, so do not remove or redo
what they arranged.

All or nothing: the rejection names `changes[i].de`, `.a`, `.parte`, `.subproceso`, `.rotulo`, `.detalle` or `.new` (the
limit) with the cause; fix that and send the whole batch again. You read it with `view` and `process`: its parts, then
its `figuras` and its `lineas`, by pages (`next_cursor`); the first page says how many there are in `diagrama`.
