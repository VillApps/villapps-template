# States of a part and a process

Which state a part is in, how it moves, and how a process takes its state. It belongs to `blueprint.md`, which has the
batch: a state is the `estado` key of a `parte` or `proceso` change in a `write`.

## The path of a part

A part walks through five states, in this order:

- `analisis`: being understood (it is born there).
- `acordado`: the person said yes to what will be done.
- `construyendo`: you are declaring its screens, loads or modules.
- `probando`: it is installed and the person is trying it.
- `funcionando`: the person says it already works for them.

Off the path: `suspendido` (for later) and `rechazado` (it will not go). Both require `razon`, one line of up to 140;
going back to a state on the path clears them, and `razon` with a state on the path is rejected. Nothing is deleted:
what no longer goes is suspended or rejected.

```text
{"kind":"parte","id":"pa-5t6y7u8i","estado":"suspendido","razon":"Orders first"}
```

## «Funcionando» is the person's to say

A batch that moves a part to `funcionando` without `confirm` writes nothing, nor the rest of the batch: it answers
`needs_yes` (ids and titles), `confirm` (a seal) and `how`. So note everything else first; then ask the person, with
those titles, and with their yes send that step alone, in its own call, with `confirm` equal to the value of the answer.
If something changed in between, nothing is applied and a new summary comes back with `seal_mismatch: true`.

## A process

A process is in the most backward state of its parts and of its direct subprocesses (each counts as one more part) that
have left `analisis`; in `analisis` if none has; suspended and rejected ones do not count. Only a whole process is noted
off the path: `estado` `suspendido` or `rechazado` with its `razon`; `estado: null` returns it to the state of its parts.
