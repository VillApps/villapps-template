# A step the AI resolves

"Classify each complaint as urgent or normal and, if it is urgent, create its task." A process of the app is a
sequence of steps. Most are **fixed logic**: compare, add up, create a record, move to the next one. Write those as
code. A step where a person would have to read and judge (decide, classify, write, extract, summarize, validate,
transform free text) can be a **request to the AI**: an `ai-step` atom. The engine asks the AI the owner chose on
this machine, without a window, and gives back a value with the shape you declared, or an error with its rule. The
next fixed step uses that value right away; no one has to act in between.

- Use an AI step only for judgement. If a rule can be written (`amount > 1000`, a date passed), write it as code: it
  is free, instant and always gives the same answer.
- The AI only answers. It never writes to the app, never sees the app's connector or tools, and never sees what the
  AI group may not read. What it answers is data for your code; your code decides what happens.

## 1. The step

`app/ai-steps/<name>.json`. `instructions` say what to do with the input and how to answer, for an AI that has never
seen the app. `criterion` is the rule the step decides with, the part the owner may want to change: `title` and `help`
are for the owner, and `default` is the factory rule, in force until the owner writes another ("The owner's rule",
below). `input` takes values by name, like a query's params, or a record of a capture screen (`"type": "record"`: the caller
gives its id and the engine reads it itself). `output.fields` is the shape of the answer: every field the code will
use, with its type; a `choice` keeps the answer to its options.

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

The complaints it reads come from a capture screen (`capture-screen.md`):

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

- The engine checks every answer against `output` and asks again when it does not fit (`attempts`, default 3); a
  run that never fits fails, it is never passed on.
- Each property, with its rule: `reference/ai-step.md`.

## The owner's rule

What is urgent, how much is too much, which tone to use: that is the owner's to decide, and it changes without you. Put
it in `criterion`, never inside `instructions`; leave there what to do and the shape of the answer.

- The engine sends the rule in force after `instructions` and tells the AI that it prevails wherever they differ: the
  owner's text if there is one, else `default`. A change applies from the next run on.
- **Tell the owner where to change it**: the engine's "AI steps" screen of the app; for an app on a server, the "AI steps"
  link of that app in "My servers". There the owner reads each step's whole instruction and its rule, writes another (up
  to 4000 characters) or goes back to the factory one, also with the app in production, and on a step that declares no
  `criterion`. The owner reads `default` there: write it in the owner's language, as a rule that makes sense by itself.
- Neither you nor the page reads or changes what the owner wrote. If asked for another rule, say where to write it; change
  `default` only if the factory one is wrong, and say it does not apply while the owner has one.
- **A rule cannot ask for anything outside `output`**: the answer is still checked against its fields and options, so one
  that asks for a third level fails with `ai_step_answer_invalid`. Say in `help` what it can decide; a new level is a
  change to `output` and to the code.
- The base's **Activity** view says of each run whether the owner's rule or the factory one was in force.

## 2. The process, in code

The process goes in a file of its own next to the view, so it can be tested without drawing anything. It calls the
step with `runAiStep(step, input, context?)` and continues with the answer. `context` (the process and the record it
works on) only goes to the log, never to the AI. Tasks are the screen of `add-a-field.md`.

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

## 3. The view that runs it

An own view (`own-view.md`) lists recent complaints through a query and runs the process for one of them. Its
`runAiStep` comes from `useAiStep()`, bound to this app.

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

Its texts (`texts.md`):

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

And its menu entry (`capture-screen.md`, step 2):

```json fragment=menu-entry
{ "label": { "en": "Attend complaints", "es": "Atender quejas" }, "icon": "table", "screen": "app.attend_complaints" }
```

## When the step does not answer

`runAiStep` throws the engine's error; `aiStepRule(error)` gives its rule and `error.message` says, in the person's
language, which step and why. By default, **stop the process and show why** (`<EngineErrorNotice error={error} />`).
Never fill in a value the AI did not give: a made-up "normal" would hide an urgent complaint.

| Rule | What happened | What the person can do |
|---|---|---|
| `denied` | The step, or a record it reads, is not granted | Grant it in the engine's permissions screen |
| `ai_client_not_chosen` | No AI is chosen for steps on this machine | Choose one in the engine's "AI steps" screen |
| `ai_client_not_installed` | The chosen AI is not on this machine | Install it, or choose another |
| `ai_client_not_signed_in` | The chosen AI is not signed in | Sign in to it, then try again |
| `ai_client_failed` | The AI did not answer as expected | Try again later |
| `ai_step_answer_invalid` | No answer had the declared shape | Make the instructions, the rule or `output` clearer |
| `ai_step_timeout` | The time limit passed (`timeout_seconds`) | Try again, or raise the limit |
| `ai_step_daily_limit` | The app used its runs of the last 24 hours | Wait, or raise the limit in "AI steps" |
| `ai_step_busy` | Every slot of the app stayed busy | Try again in a moment |

## From an action with code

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
- If the step does not answer, `ctx.run` throws the error with its rule as `code` (the rules of the table above:
  `ai_client_not_signed_in`, `ai_step_timeout`…). Do not catch it to fill in a value: let the run fail with that
  rule, or catch it only to stop cleanly.
- The step's wait counts inside the action's `timeout`: keep the step's `timeout_seconds` below the time the action
  really gets, with room for the rest of its code. A run someone starts (a button, a view, a tool, a saved change) gets
  120 s at most, so a step called from it should not use the full 120: here the step has 90 and the action 120. A
  scheduled run gets up to 3600 s. If the action's time runs out first, the run is stopped (`interrupted`, `deadline`).

## What the owner decides

- **The grant.** Running a step needs `ai-step:<id>`; granting the whole app brings its steps, like its queries and
  tools. The person can deny one step in the engine's permissions screen (`permissions.md`).
- **Which AI answers.** The owner chooses, in the engine's "AI steps" screen, which AI of this machine resolves the
  steps of every app, or none. Write instructions that any AI can follow: never assume which one it is.
- **With which rule.** Each step's `criterion`, in the app's "AI steps" screen ("The owner's rule", above).
- **How much.** Each app has a daily limit of runs and how many run at a time, in the same screen.
- **What happened.** Every run (answered, failed or denied) is in the base's **Activity** view: which step, of which
  process, which AI and version, how long, and what it received and answered.
- **On a server.** An engine running as a service (server mode) calls the AI as the service's own user: the AI has to
  be installed and signed in for that user, which whoever runs the server sets up.

## Test it with fixed answers

`npm test -- app/screens/attend_complaints` runs the process with no AI and no engine: `FakeEngine.answerAiStep(step,
answers)` takes the step's file and its answers, in order (the last one repeats when they run out), or a function of
the input. It does what the engine does: checks the input against `input`, gives each answer the shape of `output`
(or asks again and fails with `ai_step_answer_invalid`), and an answer with `rule` makes the run fail with that rule.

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
