# Un paso que resuelve la IA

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
`help` son para ella, y `default` es el criterio de fábrica, que rige mientras no escriba otro («El criterio de la
dueña», abajo). `input` recibe valores por nombre, como los parámetros de una consulta, o un registro de una pantalla de
captura (`"type": "record"`: quien llama da su id y el motor lo lee). `output.fields` es la forma de la respuesta: cada campo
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

## El criterio de la dueña

Qué es urgente, cuánto es demasiado, con qué tono: eso lo decide la dueña, y cambia sin ti. Ponlo en `criterion`, nunca
dentro de `instructions`; ahí deja qué hacer y la forma de la respuesta.

- El motor manda el criterio vigente después de `instructions` y le dice a la IA que manda donde digan cosas distintas:
  el texto de la dueña si lo hay o, si no, `default`. Un cambio rige desde la siguiente corrida.
- **Dile a la dueña dónde cambiarlo**: la pantalla «Pasos con IA» del motor, en la de su app; si la app está en un
  servidor, el enlace «Pasos con IA» de esa app en «Mis servidores». Ahí lee la instrucción entera y el criterio de cada
  paso, escribe otro (hasta 4000 caracteres) o vuelve al de fábrica, también con la app en producción y en un paso que no
  declara `criterion`. Ahí lee `default`: escríbelo en su idioma, como una regla que se entienda sola.
- Ni tú ni la página leen o cambian lo que escribió. Si te pide otro criterio, dile dónde escribirlo; cambia `default`
  solo si el de fábrica está mal, y avísale que no rige mientras ella tenga el suyo.
- **Un criterio no puede pedir nada fuera de `output`**: la respuesta se sigue revisando contra sus campos y opciones, así
  que uno que pide un tercer nivel falla con `ai_step_answer_invalid`. Di en `help` qué puede decidir; un nivel nuevo es
  un cambio de `output` y del código.
- La vista **Actividad** de la base dice de cada corrida si rigió el criterio de la dueña o el de fábrica.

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

## 3. La vista que lo corre

Una vista propia (`own-view.md`) lista las quejas recientes con una consulta y corre el proceso para una de ellas. Su
`runAiStep` sale de `useAiStep()`, ligado a esta app.

```json file=app/queries/recent_complaints.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.recent_complaints",
  "title": { "en": "Recent complaints", "es": "Quejas recientes" },
  "sql": "select id, customer, text from complaints order by id desc limit 50"
}
```

```json file=app/screens/attend_complaints/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.attend_complaints",
  "title": { "en": "Attend complaints", "es": "Atender quejas" },
  "view": "custom"
}
```

```tsx file=app/screens/attend_complaints/View.tsx
import { useState } from 'react'
import { EngineError, EngineErrorNotice, useAiStep, useEngine, useI18n, useQuery, useT, type ViewProps } from '@villapps/base'
import { attendComplaint, type Outcome } from './process'

export default function AttendComplaints({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const { client, appId } = useEngine()
  const runAiStep = useAiStep()
  const { records, loading, error } = useQuery('app.recent_complaints')
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({})
  const [failure, setFailure] = useState<EngineError | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  async function attend(id: number) {
    setBusy(id)
    setFailure(null)
    try {
      const outcome = await attendComplaint(runAiStep, client, appId, id)
      setOutcomes((all) => ({ ...all, [id]: outcome }))
    } catch (e) {
      // Stop and say why, in the engine's words (it names the step and the cause). Never guess a level.
      setFailure(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="attend-complaints">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {error ? <EngineErrorNotice error={error} /> : null}
      {failure ? <EngineErrorNotice error={failure} /> : null}
      {loading ? <p className="muted">{t('attend.loading')}</p> : null}
      <ul>
        {records.map((row) => {
          const id = Number(row.id)
          const outcome = outcomes[id]
          return (
            <li key={id} data-complaint={id}>
              <span>
                #{id} {String(row.text)}
              </span>{' '}
              <button type="button" disabled={busy !== null} onClick={() => attend(id)}>
                {busy === id ? t('attend.working') : t('attend.run')}
              </button>
              {outcome ? (
                <p className="muted">
                  {t(outcome.level === 'urgent' ? 'attend.urgent' : 'attend.normal', { reason: outcome.reason })}{' '}
                  {outcome.task === null ? t('attend.no_task') : t('attend.task', { task: outcome.task })}
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
```

Sus textos (`texts.md`):

```json fragment=messages
{
  "attend.loading": "Reading…",
  "attend.run": "Attend",
  "attend.working": "Attending…",
  "attend.urgent": "Urgent: {reason}",
  "attend.normal": "Normal: {reason}",
  "attend.task": "Task #{task} created.",
  "attend.no_task": "No task needed."
}
```

Y su entrada de menú (`capture-screen.md`, paso 2):

```json fragment=menu-entry
{ "label": { "en": "Attend complaints", "es": "Atender quejas" }, "icon": "table", "screen": "app.attend_complaints" }
```

## Cuando el paso no responde

`runAiStep` lanza el error del motor; `aiStepRule(error)` da su regla y `error.message` dice, en el idioma de la
persona, qué paso y por qué. Por omisión, **detén el proceso y di por qué** (`<EngineErrorNotice error={error} />`).
Nunca pongas un valor que la IA no dio: un «normal» inventado escondería una queja urgente.

| Regla | Qué pasó | Qué puede hacer la persona |
|---|---|---|
| `denied` | El paso, o un registro que lee, no está concedido | Concederlo en la pantalla de permisos del motor |
| `ai_client_not_chosen` | No hay una IA elegida para pasos en esta máquina | Elegir una en la pantalla «Pasos con IA» del motor |
| `ai_client_not_installed` | La IA elegida no está en esta máquina | Instalarla, o elegir otra |
| `ai_client_not_signed_in` | La IA elegida no tiene la sesión iniciada | Iniciar su sesión y volver a intentar |
| `ai_client_failed` | La IA no contestó como se esperaba | Volver a intentar más tarde |
| `ai_step_answer_invalid` | Ninguna respuesta tuvo la forma declarada | Aclarar las instrucciones, el criterio o el `output` |
| `ai_step_timeout` | Se acabó el tiempo (`timeout_seconds`) | Volver a intentar, o subir el tiempo |
| `ai_step_daily_limit` | La app gastó sus corridas de las últimas 24 horas | Esperar, o subir el límite en «Pasos con IA» |
| `ai_step_busy` | Todos los lugares de la app siguieron ocupados | Volver a intentar en un momento |

## Desde una acción con código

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
- Si el paso no responde, `ctx.run` lanza el error con su regla como `code` (las reglas de la tabla de arriba:
  `ai_client_not_signed_in`, `ai_step_timeout`…). No lo atrapes para poner un valor: deja que la corrida falle con esa
  regla, o atrápalo solo para parar en orden.
- La espera del paso cuenta dentro del `timeout` de la acción: deja el `timeout_seconds` del paso por debajo del tiempo
  que de verdad tiene la acción, con margen para el resto de su código. Una corrida que alguien inicia (un botón, una
  vista, una herramienta, un cambio guardado) tiene 120 s como máximo, así que un paso llamado desde ella no debe usar
  los 120 completos: aquí el paso tiene 90 y la acción 120. Una corrida programada tiene hasta 3600 s. Si el tiempo de la
  acción se acaba antes, la corrida se detiene (`interrupted`, `deadline`).

## Lo que decide la dueña

- **La concesión.** Correr un paso pide `ai-step:<id>`; conceder la app entera trae sus pasos, como sus consultas y
  herramientas. La persona puede negar un paso en la pantalla de permisos del motor (`permissions.md`).
- **Qué IA contesta.** La dueña elige, en la pantalla «Pasos con IA» del motor, qué IA de esta máquina resuelve los
  pasos de todas las apps, o ninguna. Escribe instrucciones que cualquier IA pueda seguir: nunca supongas cuál es.
- **Con qué criterio.** El `criterion` de cada paso, en la pantalla «Pasos con IA» de la app («El criterio de la dueña»,
  arriba).
- **Cuánto.** Cada app tiene un límite de corridas al día y cuántas a la vez, en la misma pantalla.
- **Qué pasó.** Cada corrida (respondida, fallida o negada) sale en la vista **Actividad** de la base: qué paso, de
  qué proceso, qué IA y versión, cuánto tardó, y qué recibió y qué contestó.
- **En un servidor.** Un motor que corre como servicio (modo servidor) llama a la IA como el usuario propio del
  servicio: la IA tiene que estar instalada y con la sesión iniciada para ese usuario, y eso lo prepara quien opera el
  servidor.

## Pruébalo con respuestas fijas

`npm test -- app/screens/attend_complaints` corre el proceso sin IA y sin motor: `FakeEngine.answerAiStep(paso,
respuestas)` recibe el archivo del paso y sus respuestas, en orden (la última se repite si se acaban), o una función
de la entrada. Hace lo que el motor: comprueba la entrada contra `input`, deja cada respuesta con la forma de `output`
(o la vuelve a pedir y falla con `ai_step_answer_invalid`), y una respuesta con `rule` hace fallar la corrida con esa
regla.

```ts file=app/screens/attend_complaints/process.test.ts
import { describe, expect, it } from 'vitest'
import { aiStepRule, aiSteps } from '@villapps/base'
import { atomEntry, FakeEngine } from '@villapps/base/testing'
import classify from '../../ai-steps/classify_complaint.json'
import tasks from '../tasks/screen.json'
import { attendComplaint } from './process'

// The process with fixed answers: no AI, no engine. Each case says what the step answers.
function engine() {
  const fake = new FakeEngine()
  fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.tasks', ref: 'screen:app.tasks' as never, file: 'app/screens/tasks/screen.json', definition: tasks as never }))
  fake.tables.tasks = []
  return { fake, client: fake.client(), runAiStep: aiSteps(fake.client(), fake.appId) }
}

describe('attend a complaint', () => {
  it('an urgent complaint gets its task right away', async () => {
    const { fake, client, runAiStep } = engine()
    fake.answerAiStep(classify, [{ output: { level: 'urgent', reason: 'No power since yesterday' } }])
    const outcome = await attendComplaint(runAiStep, client, fake.appId, 12)
    expect(outcome.level).toBe('urgent')
    expect(fake.tables.tasks).toHaveLength(1)
    expect(fake.tables.tasks![0]!.title).toBe('Complaint #12: No power since yesterday')
    expect(fake.aiStepRuns[0]!.input).toEqual({ complaint: 12 })
  })

  it('a normal complaint creates nothing', async () => {
    const { fake, client, runAiStep } = engine()
    fake.answerAiStep(classify, [{ output: { level: 'normal', reason: 'A late delivery' } }])
    expect((await attendComplaint(runAiStep, client, fake.appId, 13)).task).toBeNull()
    expect(fake.tables.tasks).toHaveLength(0)
  })

  it('if the step does not answer, the process stops with its rule and creates nothing', async () => {
    const { fake, client, runAiStep } = engine()
    fake.answerAiStep(classify, [{ rule: 'ai_client_not_signed_in' }])
    const error = await attendComplaint(runAiStep, client, fake.appId, 14).catch((e: unknown) => e)
    expect(aiStepRule(error)).toBe('ai_client_not_signed_in')
    expect(fake.tables.tasks).toHaveLength(0)
  })
})
```
