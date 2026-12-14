# A step the AI resolves

How to declare a step the AI resolves (an `ai-step` atom) and call it from the code of a process; the rest is under
"More".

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
are for the owner, and `default` is the factory rule, in force until the owner writes another (`ai-step-owner.md`).
`input` takes values by name, like a query's params, or a record of a capture screen (`"type": "record"`: the caller
gives its id and the engine reads it itself). `output.fields` is the shape of the answer: every field the code will use,
with its type; a `choice` keeps the answer to its options.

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

## When the step does not answer

`runAiStep` throws the engine's error; `aiStepRule(error)` gives its rule and `error.message` says, in the person's
language, which step and why. By default, **stop the process and show why** (`<EngineErrorNotice error={error} />`).
Never fill in a value the AI did not give: a made-up "normal" would hide an urgent complaint.

Each rule, what happened and what the person can do: `ai-step-errors.md`. To run the process from a screen, an own
view gets `runAiStep` from `useAiStep()`: `ai-step-view.md`.

## More

- `ai-step-owner.md` — the owner's rule (`criterion`), and what else the owner decides: grant, AI, limits, Activity.
- `ai-step-view.md` — the own view that lists records and runs the process, with its query, texts and menu entry.
- `ai-step-errors.md` — each rule a step fails with, what happened and what the person can do.
- `ai-step-function.md` — calling the step from an action with code (`ctx.run`) and its time limits.
- `ai-step-test.md` — testing the process with fixed answers, with no AI and no engine.
