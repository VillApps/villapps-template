# Testing an AI step with fixed answers

How to test the process that calls a step the AI resolves, with fixed answers and no AI or engine. It belongs to
`ai-step.md`, which declares the step `app.classify_complaint` and writes the process `attendComplaint`.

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
