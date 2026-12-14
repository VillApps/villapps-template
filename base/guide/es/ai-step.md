# Un paso que resuelve la IA

Cómo declarar un paso que resuelve la IA (un átomo `ai-step`) y llamarlo desde el código de un proceso; lo demás está en
«Más».

«Clasifica cada queja como urgente o normal y, si es urgente, crea su tarea.» Un proceso de la app es una serie de
pasos. Casi todos son **lógica fija**: comparar, sumar, crear un registro, pasar al siguiente. Esos se escriben como
código. Un paso en el que una persona tendría que leer y juzgar (decidir, clasificar, redactar, extraer, resumir,
validar, transformar texto libre) puede ser una **petición a la IA**: un átomo `ai-step`. El motor se lo pide a la IA
que la dueña eligió en esta máquina, sin ventana, y devuelve un valor con la forma que declaraste, o un error con su
regla. El paso fijo siguiente usa ese valor en el acto; nadie tiene que hacer nada en medio.

- Usa un paso de IA solo para juzgar. Si la regla se puede escribir (`monto > 1000`, una fecha vencida), escríbela
  como código: no cuesta, es instantánea y siempre da lo mismo.
- La IA solo contesta. Nunca escribe en la app, no ve el conector ni las herramientas de la app y no ve lo que el
  grupo de la IA no puede leer. Lo que contesta son datos para tu código; tu código decide qué pasa.

## 1. El paso

`app/ai-steps/<nombre>.json`. `instructions` dice qué hacer con la entrada y cómo contestar, para una IA que nunca ha
visto la app. `criterion` es la regla con la que decide el paso, la parte que la dueña puede querer cambiar: `title` y
`help` son para ella, y `default` es el criterio de fábrica, que rige mientras no escriba otro (`ai-step-owner.md`).
`input` recibe valores por nombre, como los parámetros de una consulta, o un registro de una pantalla de captura
(`"type": "record"`: quien llama da su id y el motor lo lee). `output.fields` es la forma de la respuesta: cada campo
que el código va a usar, con su tipo; un `choice` limita la respuesta a sus opciones.

```json file=app/ai-steps/classify_complaint.json
{
  "$schema": "../../base/schemas/ai-step.schema.json",
  "kind": "ai-step",
  "id": "app.classify_complaint",
  "title": { "en": "Classify a complaint", "es": "Clasificar una queja" },
  "instructions": "Decide whether this customer complaint is urgent or normal. Give the reason in one short sentence, in the language of the complaint.",
  "criterion": {
    "title": { "en": "What makes a complaint urgent", "es": "Qué hace urgente una queja" },
    "help": { "en": "Say which complaints cannot wait. Everything else is normal.", "es": "Di qué quejas no pueden esperar. Todo lo demás es normal." },
    "default": "Urgent: a safety risk, a customer left without service, or a deadline within a day. Everything else is normal."
  },
  "input": [
    { "name": "complaint", "type": "record", "screen": "app.complaints", "required": true }
  ],
  "output": {
    "fields": {
      "level": { "type": "choice", "options": ["urgent", "normal"] },
      "reason": { "type": "text", "description": "Why, in one short sentence." }
    }
  },
  "timeout_seconds": 90
}
```

Las quejas que lee vienen de una pantalla de captura (`capture-screen.md`):

```json file=app/screens/complaints/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.complaints",
  "title": { "en": "Complaints", "es": "Quejas" },
  "table": "complaints",
  "fields": [
    { "name": "customer", "label": { "en": "Customer", "es": "Cliente" }, "type": "text", "max": 120 },
    { "name": "text", "label": { "en": "Complaint", "es": "Queja" }, "type": "text", "required": true, "max": 2000 }
  ],
  "list": { "columns": ["id", "customer", "text"], "order": { "column": "id", "dir": "desc" } }
}
```

- El motor revisa cada respuesta contra `output` y vuelve a preguntar cuando no cuadra (`attempts`, 3 por omisión);
  una corrida que nunca cuadra falla, nunca se pasa.
- Cada propiedad, con su regla: `reference/ai-step.md`.

## 2. El proceso, en código

El proceso va en un archivo propio junto a la vista, para poder probarlo sin pintar nada. Llama al paso con
`runAiStep(paso, entrada, contexto?)` y sigue con la respuesta. `context` (el proceso y el registro en que trabaja)
solo va a la bitácora, nunca a la IA. Las tareas son la pantalla de `add-a-field.md`.

```ts file=app/screens/attend_complaints/process.ts
import type { EngineClient, RunAiStep } from '@villapps/base'

export type Level = 'urgent' | 'normal'

/** The answer of app.classify_complaint: the fields of its `output`. */
export interface Classification {
  level: Level
  reason: string
}

export interface Outcome {
  complaint: number
  level: Level
  reason: string
  /** The task created for an urgent complaint; null for a normal one. */
  task: number | null
}

/**
 * The process: fixed steps around one request to the AI. If the step does not answer, `runAiStep` throws and the
 * process stops there: nothing is created and no value is made up.
 */
export async function attendComplaint(runAiStep: RunAiStep, client: EngineClient, appId: string, complaint: number): Promise<Outcome> {
  // 1. The request to the AI: classify. The answer has exactly the fields of the step's output.
  const { level, reason } = await runAiStep<Classification>(
    'app.classify_complaint',
    { complaint },
    { process: 'attend_complaints', record: `app.complaints/${complaint}` },
  )
  // 2. Fixed logic: only an urgent complaint gets a task, right away, with no one in between.
  if (level !== 'urgent') return { complaint, level, reason, task: null }
  const created = await client.createRecord(appId, 'app.tasks', {
    title: `Complaint #${complaint}: ${reason}`.slice(0, 120),
    status: 'open',
    risk: 'high',
  })
  return { complaint, level, reason, task: created.record.id }
}
```

## Cuando el paso no responde

`runAiStep` lanza el error del motor; `aiStepRule(error)` da su regla y `error.message` dice, en el idioma de la
persona, qué paso y por qué. Por omisión, **detén el proceso y di por qué** (`<EngineErrorNotice error={error} />`).
Nunca pongas un valor que la IA no dio: un «normal» inventado escondería una queja urgente.

Cada regla, qué pasó y qué puede hacer la persona: `ai-step-errors.md`. Para correr el proceso desde una pantalla, una
vista propia saca `runAiStep` de `useAiStep()`: `ai-step-view.md`.

## Más

- `ai-step-owner.md` — el criterio de la dueña (`criterion`) y lo demás que decide: concesión, IA, límites, Actividad.
- `ai-step-view.md` — la vista propia que lista registros y corre el proceso, con su consulta, textos y entrada de menú.
- `ai-step-errors.md` — cada regla con la que falla un paso, qué pasó y qué puede hacer la persona.
- `ai-step-function.md` — llamar al paso desde una acción con código (`ctx.run`) y sus límites de tiempo.
- `ai-step-test.md` — probar el proceso con respuestas fijas, sin IA y sin motor.
