# A tool for AIs

"Let the AI tell me how many open tasks are at risk." A tool is one file, `app/tools/<name>.json`, that runs one query
atom, or one action with code (section below). The engine publishes it to every AI connected to the app as one more
tool, named `<origin>_<name>` (`app.risk_summary` is `app_risk_summary`), with the description you write and an input
built from the query's parameters.

```json file=app/tools/risk_summary.json
{
  "$schema": "../../base/schemas/tool.schema.json",
  "kind": "tool",
  "id": "app.risk_summary",
  "title": { "en": "Risk summary", "es": "Resumen de riesgo" },
  "description": {
    "en": "Counts the open tasks at each risk level (low, medium, high). Use it to answer how many open tasks are at risk, before suggesting what to do first.",
    "es": "Cuenta las tareas abiertas de cada nivel de riesgo (bajo, medio, alto). Úsala para responder cuántas tareas abiertas están en riesgo, antes de sugerir qué hacer primero."
  },
  "query": "app.risk_counts",
  "suggested_grants": [
    {
      "group": "ai",
      "atom": "tool:app.risk_summary",
      "effect": "grant",
      "note": { "en": "Lets your AI read the risk summary.", "es": "Deja que tu IA lea el resumen de riesgo." }
    }
  ]
}
```

It runs this query (the same one as in `own-library.md`):

```json file=app/queries/risk_counts.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.risk_counts",
  "title": { "en": "Open tasks by risk", "es": "Tareas abiertas por riesgo" },
  "description": { "en": "How many open tasks there are at each risk level.", "es": "Cuántas tareas abiertas hay en cada nivel de riesgo." },
  "sql": "select coalesce(risk, '') as risk, count(*)::integer as total from tasks where status = 'open' group by 1 order by 1"
}
```

- Write the `description` for an AI that has never seen the app: what the tool returns and when to use it. It is sent
  in the app's language.
- Each query parameter becomes an input of the tool, with the parameter's `description`; a parameter with
  `"required": true` must be given.
- A tool is listed only to an AI the person granted both the tool and its query, and, if the query reads an external
  database, its source (`source.md`). `suggested_grants` only suggests
  (`permissions.md`).
- A tool with a query only reads, through its query, with the AI's permissions. The engine's log of writes is never offered as a
  tool.
- Save the file: the engine tells every connected AI that its list of tools changed, without restarting the app.

## A tool that runs an action with code

When the AI should be able to **do** something only code does, the tool names an action with code (`function.md`)
with `function` instead of `query`. This one runs the action `app.check_address` of `function-http.md`:

```json file=app/tools/check_address.json
{
  "$schema": "../../base/schemas/tool.schema.json",
  "kind": "tool",
  "id": "app.check_address",
  "title": { "en": "Check a postal code", "es": "Revisar un código postal" },
  "description": {
    "en": "Asks the address service whether a postal code exists and, if it does, its city. Use it before saving an address the person dictated.",
    "es": "Pregunta al servicio de direcciones si un código postal existe y, si existe, su ciudad. Úsala antes de guardar una dirección que la persona dictó."
  },
  "function": "app.check_address",
  "suggested_grants": [
    {
      "group": "ai",
      "atom": "tool:app.check_address",
      "effect": "grant",
      "note": { "en": "Lets your AI check postal codes.", "es": "Deja que tu IA revise códigos postales." }
    }
  ]
}
```

- The tool's input is the action's `input`. An action whose `input` is not an object gets it in a property `input`;
  one with no `input` takes none.
- The AI calls it and waits for the run to end: it gets `{ run, state, result }`, with what the code returned, or an
  error with the rule `function_run_failed` (and the error the code threw) or `function_run_interrupted`.
- **It runs with the AI's permissions**, cut to the action's `asks`: what the AI may not read or write is refused
  inside the run, whatever group the owner chose for its scheduled runs. Its time limit is the one of a button (60
  seconds by default, 120 at most).
- It is listed only when the person granted the AI both the tool and the action, and **only while the owner has the
  action approved**. The tool approves nothing: until the owner approves the action, the AI does not see it.

A tool lets a connected AI read, or run an action, when it is asked. For a step of a process that the AI resolves inside the app
(classify, decide, extract…), see `ai-step.md`.
