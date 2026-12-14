# An AI step from an action with code

How an action with code calls a step the AI resolves with `ctx.run`, and how their time limits fit. It belongs to
`ai-step.md`, which declares the step `app.classify_complaint` (with `timeout_seconds: 90`).

The same process can run in the engine, as an action with code (`function.md`): from a button on the complaints list,
on a schedule, or as a tool of a connected AI. The action lists the step in `asks.calls` and calls it with
`ctx.run`:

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

- `ctx.run('ai-step:<id>', input)` works like `runAiStep`: it answers `{ run, step, status, output, client, attempts,
  duration_ms }`, and `output` has the fields of the step's `output`. Only a step listed in `asks.calls`, written the
  same way, can be called (otherwise `function_call_not_asked`); another action never (`function_call_function_refused`).
- It runs with the permissions of whoever runs the action (for a scheduled run, the group the owner chose when
  approving it): a person or an AI who may not use the step gets `permission_denied`.
- If the step does not answer, `ctx.run` throws the error with its rule as `code` (the rules of `ai-step-errors.md`:
  `ai_client_not_signed_in`, `ai_step_timeout`…). Do not catch it to fill in a value: let the run fail with that
  rule, or catch it only to stop cleanly.
- The step's wait counts inside the action's `timeout`: keep the step's `timeout_seconds` below the time the action
  really gets, with room for the rest of its code. A run someone starts (a button, a view, a tool, a saved change) gets
  120 s at most, so a step called from it should not use the full 120: here the step has 90 and the action 120. A
  scheduled run gets up to 3600 s. If the action's time runs out first, the run is stopped (`interrupted`, `deadline`).
