# Un paso de IA desde una acción con código

Cómo una acción con código llama a un paso que resuelve la IA con `ctx.run`, y cómo cuadran sus límites de tiempo.
Pertenece a `ai-step.md`, que declara el paso `app.classify_complaint` (con `timeout_seconds: 90`).

El mismo proceso puede correr en el motor, como una acción con código (`function.md`): desde un botón de la lista de
quejas, cada cierto tiempo, o como herramienta de una IA conectada. La acción pone el paso en `asks.calls` y lo llama
con `ctx.run`:

```json file=app/functions/attend_complaint/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.attend_complaint",
  "title": { "en": "Attend a complaint", "es": "Atender una queja" },
  "description": { "en": "Classifies the chosen complaint and, if it is urgent, creates its task.", "es": "Clasifica la queja elegida y, si es urgente, crea su tarea." },
  "timeout": 120,
  "triggers": {
    "buttons": [
      { "screen": "app.complaints", "label": { "en": "Attend", "es": "Atender" }, "selection": "one" }
    ]
  },
  "asks": {
    "calls": ["ai-step:app.classify_complaint"],
    "writes": [{ "screen": "app.tasks", "actions": ["create"] }]
  }
}
```

```js file=app/functions/attend_complaint/main.js
export default async function (ctx) {
  const [chosen] = ctx.selection.records
  if (!chosen) throw new Error('The chosen complaint is no longer visible to you.')
  const complaint = chosen.id
  // The request to the AI. If the step does not answer, ctx.run throws its rule and the run stops: nothing is created.
  const answer = await ctx.run('ai-step:app.classify_complaint', { complaint })
  const { level, reason } = answer.output
  if (level !== 'urgent') return { complaint, level, task: null }
  const created = await ctx.records.create('app.tasks', {
    title: `Complaint #${complaint}: ${reason}`.slice(0, 120),
    status: 'open',
    risk: 'high',
  })
  return { complaint, level, task: created.record.id }
}
```

- `ctx.run('ai-step:<id>', input)` funciona como `runAiStep`: contesta `{ run, step, status, output, client, attempts,
  duration_ms }`, y `output` trae los campos del `output` del paso. Solo se puede llamar un paso que está en
  `asks.calls`, escrito igual (si no, `function_call_not_asked`); otra acción nunca (`function_call_function_refused`).
- Corre con los permisos de quien corre la acción (en una corrida programada, el grupo que eligió el dueño al
  aprobarla): una persona o una IA que no puede usar el paso recibe `permission_denied`.
- Si el paso no responde, `ctx.run` lanza el error con su regla como `code` (las reglas de `ai-step-errors.md`:
  `ai_client_not_signed_in`, `ai_step_timeout`…). No lo atrapes para poner un valor: deja que la corrida falle con esa
  regla, o atrápalo solo para parar en orden.
- La espera del paso cuenta dentro del `timeout` de la acción: deja el `timeout_seconds` del paso por debajo del tiempo
  que de verdad tiene la acción, con margen para el resto de su código. Una corrida que alguien inicia (un botón, una
  vista, una herramienta, un cambio guardado) tiene 120 s como máximo, así que un paso llamado desde ella no debe usar
  los 120 completos: aquí el paso tiene 90 y la acción 120. Una corrida programada tiene hasta 3600 s. Si el tiempo de la
  acción se acaba antes, la corrida se detiene (`interrupted`, `deadline`).
