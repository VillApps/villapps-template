# Probar un paso de IA con respuestas fijas

Cómo probar el proceso que llama a un paso que resuelve la IA, con respuestas fijas y sin IA ni motor. Pertenece a
`ai-step.md`, que declara el paso `app.classify_complaint` y escribe el proceso `attendComplaint`.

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
