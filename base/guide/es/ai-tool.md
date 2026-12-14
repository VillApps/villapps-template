# Una herramienta para las IAs

«Que la IA me diga cuántas tareas abiertas están en riesgo.» Una herramienta es un archivo, `app/tools/<nombre>.json`,
que corre un átomo de consulta, o una acción con código (sección de abajo). El motor se la publica a cada IA conectada
a la app como una herramienta más, llamada `<origen>_<nombre>` (`app.risk_summary` es `app_risk_summary`), con la
descripción que escribas y una entrada armada con los parámetros de la consulta.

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

Corre esta consulta (la misma de `own-library.md`):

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

- Escribe la `description` para una IA que nunca ha visto la app: qué devuelve la herramienta y cuándo usarla. Se manda
  en el idioma de la app.
- Cada parámetro de la consulta se vuelve una entrada de la herramienta, con la `description` del parámetro; un
  parámetro con `"required": true` se tiene que dar.
- Una herramienta solo se lista a una IA a la que la persona le concedió la herramienta y su consulta y, si la
  consulta lee una base externa, su fuente (`source.md`).
  `suggested_grants` solo sugiere (`permissions.md`).
- Una herramienta con consulta solo lee, por su consulta, con los permisos de la IA. La bitácora de escrituras del motor nunca se
  ofrece como herramienta.
- Guarda el archivo: el motor le avisa a cada IA conectada que su lista de herramientas cambió, sin reiniciar la app.

## Una herramienta que corre una acción con código

Cuando la IA debe poder **hacer** algo que solo el código hace, la herramienta nombra una acción con código
(`function.md`) con `function` en lugar de `query`. Esta corre la acción `app.check_address` de `function-http.md`:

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

- La entrada de la herramienta es el `input` de la acción. Una acción cuyo `input` no es un objeto lo recibe en una
  propiedad `input`; una sin `input` no recibe ninguna.
- La IA la llama y espera a que la corrida termine: recibe `{ run, state, result }`, con lo que devolvió el código, o
  un error con la regla `function_run_failed` (y el error que lanzó el código) o `function_run_interrupted`.
- **Corre con los permisos de la IA**, recortados al `asks` de la acción: lo que la IA no puede leer o escribir se
  niega dentro de la corrida, sea cual sea el grupo que el dueño eligió para sus corridas programadas. Su límite de
  tiempo es el de un botón (60 segundos por omisión, 120 como máximo).
- Solo se lista cuando la persona le concedió a la IA la herramienta y la acción, y **solo mientras el dueño tiene la
  acción aprobada**. La herramienta no aprueba nada: hasta que el dueño apruebe la acción, la IA no la ve.

Una herramienta deja que una IA conectada lea, o corra una acción, cuando se le pide. Para un paso de un proceso que la IA resuelve dentro
de la app (clasificar, decidir, extraer…), ve `ai-step.md`.
