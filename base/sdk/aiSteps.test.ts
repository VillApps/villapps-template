import { describe, expect, it } from 'vitest'
import { FakeEngine, type FakeAiStepDefinition } from '../testing/fake-engine'
import { atomEntry } from '../testing/fixtures'
import { aiStepRule, aiSteps } from './aiSteps'
import { EngineError } from './errors'

type Level = { level: 'urgent' | 'normal'; reason: string }

/** A step like the one in the guide's recipe: a complaint (record) and an optional channel; a level and its reason. */
const classify: FakeAiStepDefinition = {
  kind: 'ai-step',
  id: 'app.classify',
  title: 'Classify a complaint',
  instructions: 'Classify the complaint as urgent or normal.',
  input: [
    { name: 'complaint', type: 'record', screen: 'app.complaints', required: true },
    { name: 'channel', type: 'text' },
    { name: 'text', type: 'text' },
  ],
  output: { fields: { level: { type: 'choice', options: ['urgent', 'normal'] }, reason: { type: 'text' } } },
  attempts: 2,
}

const caught = async (p: Promise<unknown>): Promise<EngineError> => {
  const e = await p.catch((x: unknown) => x)
  expect(e).toBeInstanceOf(EngineError)
  return e as EngineError
}

describe('AI steps · runAiStep', () => {
  it('sends the input and the context to the step route and returns its output with its shape', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(classify, [{ output: { level: 'urgent', reason: 'no power' } }])
    const runAiStep = aiSteps(fake.client(), fake.appId)
    const out = await runAiStep<Level>('app.classify', { complaint: 7 }, { process: 'attend', record: 'app.complaints/7' })
    expect(out).toEqual({ level: 'urgent', reason: 'no power' })
    const req = fake.requests.at(-1)!
    expect([req.method, req.path]).toEqual(['POST', '/v1/apps/my_app/ai-steps/app.classify/runs'])
    expect(req.body).toEqual({ input: { complaint: 7 }, context: { process: 'attend', record: 'app.complaints/7' } })
    expect(fake.aiStepRuns).toEqual([{ step: 'app.classify', input: { complaint: 7 }, context: { process: 'attend', record: 'app.complaints/7' }, status: 'answered', rule: null }])
    const entry = fake.auditLog.at(-1)!
    expect(entry.action).toBe('ai_step')
    expect(entry.after!['@input_records']).toBe(JSON.stringify({ complaint: 'app.complaints' }))
  })

  it('a step that did not answer throws the engine error with its rule, the code and the status of each case', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(classify, [{ rule: 'ai_client_not_signed_in' }, { rule: 'ai_step_answer_invalid' }, { rule: 'ai_step_timeout' }])
    const runAiStep = aiSteps(fake.client(), fake.appId)
    const seen: Array<[number, string, string | null]> = []
    for (let i = 0; i < 3; i++) {
      const e = await caught(runAiStep('app.classify', { complaint: 1 }))
      seen.push([e.status, e.code, aiStepRule(e)])
    }
    expect(seen).toEqual([
      [409, 'conflict', 'ai_client_not_signed_in'],
      [422, 'validation_failed', 'ai_step_answer_invalid'],
      [504, 'query_timeout', 'ai_step_timeout'],
    ])
    // Without fixed answers: like an engine with no AI chosen. Denied: `denied` with the atom.
    fake.defineAiStep({ ...classify, id: 'app.other' })
    expect(aiStepRule(await runAiStep('app.other', { complaint: 1 }).catch((x: unknown) => x))).toBe('ai_client_not_chosen')
    fake.atoms.push(atomEntry({ kind: 'ai-step', id: 'app.secret', ref: 'ai-step:app.secret' as never, definition: { ...classify, id: 'app.secret' } as never, granted: false }))
    const denied = await caught(runAiStep('app.secret', { complaint: 1 }))
    expect([denied.status, aiStepRule(denied), denied.details[0]!.atom]).toEqual([403, 'denied', 'ai-step:app.secret'])
    expect(fake.aiStepRuns.map((r) => r.status)).toEqual(['failed', 'failed', 'failed', 'failed', 'denied'])
    expect(aiStepRule(new Error('x'))).toBeNull()
  })

  it('answers can depend on the input', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(classify, (input) => ({ output: { level: String(input.text).includes('fire') ? 'urgent' : 'normal', reason: 'x' } }))
    const runAiStep = aiSteps(fake.client(), fake.appId)
    expect((await runAiStep<Level>('app.classify', { complaint: 1, text: 'fire!' })).level).toBe('urgent')
    expect((await runAiStep<Level>('app.classify', { complaint: 1, text: 'late' })).level).toBe('normal')
  })
})

// The fake engine answers with the shape of the real engine.
describe('AI steps · the fake engine has the shape of the engine', () => {
  const shaped: FakeAiStepDefinition = {
    kind: 'ai-step',
    id: 'app.invoice',
    title: 'Read an invoice',
    instructions: 'Read the invoice.',
    input: [
      { name: 'amount', type: 'decimal', required: true },
      { name: 'copies', type: 'integer', default: 1 },
      { name: 'on', type: 'date' },
    ],
    output: {
      fields: {
        total: { type: 'decimal' },
        note: { type: 'text', required: false },
        tags: { type: 'text', list: true, required: false },
      },
    },
  }

  it('a decimal comes out as its canonical text and an optional field that did not come comes out as null', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(shaped, [{ output: { total: 12.5 } }, { output: { total: ' 7.25 ', note: 'ok', tags: ['a'] } }])
    const run = aiSteps(fake.client(), fake.appId)
    expect(await run('app.invoice', { amount: '12.50' })).toEqual({ total: '12.5', note: null, tags: null })
    expect(await run('app.invoice', { amount: 3 })).toEqual({ total: '7.25', note: 'ok', tags: ['a'] })
  })

  it('an extra key or an option that is not there is asked again and, with no attempts left, it is ai_step_answer_invalid with its pointer', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(classify, [{ output: { level: 'high', reason: 'x' } }, { output: { level: 'urgent', reason: 'x', extra: 1 } }, { output: { level: 'normal', reason: 'y' } }])
    const run = aiSteps(fake.client(), fake.appId)
    const e = await caught(run('app.classify', { complaint: 1 }))
    expect([e.status, e.code, aiStepRule(e), e.details[0]!.field]).toEqual([422, 'validation_failed', 'ai_step_answer_invalid', '/extra'])
    expect(fake.auditLog.at(-1)!.after!['@attempts']).toBe(2)
    // the next run continues with the third answer, which fits
    expect(await run('app.classify', { complaint: 1 })).toEqual({ level: 'normal', reason: 'y' })
    const choice = new FakeEngine()
    choice.answerAiStep({ ...classify, attempts: 1 }, [{ output: { level: 'high', reason: 'x' } }])
    const c = await caught(aiSteps(choice.client(), choice.appId)('app.classify', { complaint: 1 }))
    expect([aiStepRule(c), c.details[0]!.field]).toEqual(['ai_step_answer_invalid', '/level'])
  })

  it('the input is checked as in the engine: unknown_field, param_missing and param_type, without a run', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(shaped, [{ output: { total: 1 } }])
    const run = aiSteps(fake.client(), fake.appId)
    const cases: Array<[Record<string, unknown>, string, string]> = [
      [{ amount: 1, nope: 2 }, 'unknown_field', 'nope'],
      [{}, 'param_missing', 'amount'],
      [{ amount: 'mucho' }, 'param_type', 'amount'],
      [{ amount: 1, copies: 1.5 }, 'param_type', 'copies'],
      [{ amount: 1, on: '2026-02-30' }, 'param_type', 'on'],
    ]
    for (const [input, rule, field] of cases) {
      const e = await caught(run('app.invoice', input as never))
      expect([e.status, e.code, aiStepRule(e), e.details[0]!.field]).toEqual([400, 'bad_request', rule, field])
    }
    const records = new FakeEngine()
    records.answerAiStep(classify, [{ output: { level: 'normal', reason: 'x' } }])
    const e = await caught(aiSteps(records.client(), records.appId)('app.classify', { complaint: 0 }))
    expect([aiStepRule(e), e.details[0]!.field]).toEqual(['param_type', 'complaint'])
    expect(fake.aiStepRuns).toHaveLength(0)
    expect(records.aiStepRuns).toHaveLength(0)
    // a step that does not exist is 404, as in the engine
    const missing = await caught(run('app.nope', {}))
    expect([missing.status, missing.code]).toEqual([404, 'not_found'])
  })

  it('when the fixed answers run out the last one is repeated, like the engine\'s test AI', async () => {
    const fake = new FakeEngine()
    fake.answerAiStep(classify, [{ output: { level: 'urgent', reason: 'a' } }, { output: { level: 'normal', reason: 'b' } }])
    const run = aiSteps(fake.client(), fake.appId)
    const got = []
    for (let i = 0; i < 3; i++) got.push((await run<Level>('app.classify', { complaint: 1 })).reason)
    expect(got).toEqual(['a', 'b', 'b'])
    expect(() => fake.answerAiStep(classify, [])).toThrow(/1 to 50/)
  })
})

describe('the fake engine · several writes at once (batch)', () => {
  it('applies everything in order or nothing, with the index of the one that failed', async () => {
    const fake = new FakeEngine()
    const client = fake.client()
    const note = fake.insert('notes', { title: 'one' })
    const results = await client.runBatch(fake.appId, [
      { op: 'create', screen: 'app.notes', values: { title: 'two' } },
      { op: 'update', screen: 'app.notes', id: note.id, values: { title: 'uno' } },
    ])
    expect(results.map((r) => [r.op, r.screen, r.id])).toEqual([
      ['create', 'app.notes', 2],
      ['update', 'app.notes', note.id],
    ])
    expect(fake.tables.notes!.map((n) => n.title)).toEqual(['uno', 'two'])
    const before = JSON.stringify(fake.tables)
    const audits = fake.auditLog.length
    const e = await caught(
      client.runBatch(fake.appId, [
        { op: 'create', screen: 'app.notes', values: { title: 'three' } },
        { op: 'update', screen: 'app.notes', id: 999, values: { title: 'x' } },
      ]),
    )
    expect([e.status, e.details[0]!.index]).toEqual([404, 1])
    expect(JSON.stringify(fake.tables)).toBe(before)
    expect(fake.auditLog.length).toBe(audits)
  })
})
