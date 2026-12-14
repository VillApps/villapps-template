import { describe, expect, it, vi } from 'vitest'
import { FakeEngine } from '../testing/fake-engine'
import { EngineError } from './errors'
import { functionErrorName, functionRule, functions, FunctionRunError, runFunctionAndWait } from './functions'

const charge = {
  title: { en: 'Charge orders', es: 'Cobrar pedidos' },
  description: 'Charges the selected orders.',
  input: { type: 'object', properties: { currency: { enum: ['MXN', 'USD'] }, limit: { type: 'integer', minimum: 1 } }, required: ['currency'] },
  buttons: [{ screen: 'app.notes', label: { en: 'Charge', es: 'Cobrar' }, selection: 'many' as const }],
}

const caught = async (p: Promise<unknown>): Promise<unknown> => p.then(() => { throw new Error('no falló') }, (x: unknown) => x)

describe('actions with code · SDK', () => {
  it('listAvailableFunctions returns only the approved and granted ones, with their buttons as text', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.defineFunction('app.pending', { title: 'Pending', state: 'pending_approval' })
    fake.defineFunction('app.nogrant', { title: 'Denied' })
    fake.deny('function:app.nogrant')
    fake.defineFunction('app.bare', { title: 'Bare' })
    const list = await fake.client().listAvailableFunctions(fake.appId)
    expect(list).toEqual([
      { id: 'app.charge', title: 'Charge orders', description: 'Charges the selected orders.', input: charge.input, buttons: [{ screen: 'app.notes', label: 'Charge', selection: 'many' }] },
      { id: 'app.bare', title: 'Bare', description: null, input: null, buttons: [] },
    ])
    const req = fake.requests.at(-1)!
    expect([req.method, req.path]).toEqual(['GET', '/v1/apps/my_app/functions/available'])
  })

  it('runFunction sends input and selection to the action\'s route and returns the run', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    const run = await fake.client().runFunction(fake.appId, 'app.charge', { input: { currency: 'MXN' }, selection: { screen: 'app.notes', ids: [1, 2] } })
    expect(run).toMatchObject({ id: 1, function: 'app.charge', state: 'running', input: { currency: 'MXN' }, selection: { screen: 'app.notes', ids: [1, 2] } })
    const req = fake.requests.at(-1)!
    expect([req.method, req.path]).toEqual(['POST', '/v1/apps/my_app/functions/app.charge/runs'])
    expect(req.body).toEqual({ input: { currency: 'MXN' }, selection: { screen: 'app.notes', ids: [1, 2] } })
  })

  it('the engine rejects without running: input that does not fit, no declared input, foreign selection, denied, not approved, nonexistent', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.defineFunction('app.plain', { title: 'Plain', state: 'revoked' })
    fake.defineFunction('app.noinput', { title: 'No input' })
    fake.defineFunction('app.hidden', { title: 'Secret' })
    fake.deny('function:app.hidden')
    const c = fake.client()
    const seen: Array<[number, string | null, string | undefined]> = []
    const cases: Array<[string, Parameters<typeof c.runFunction>[2]]> = [
      ['app.charge', { input: { currency: 'EUR' } }],
      ['app.charge', {}],
      ['app.charge', { input: { currency: 'MXN', limit: 0 } }],
      ['app.noinput', { input: { x: 1 } }],
      ['app.charge', { input: { currency: 'MXN' }, selection: { screen: 'app.tags', ids: [1] } }],
      ['app.hidden', {}],
      ['app.plain', {}],
      ['app.nope', {}],
    ]
    for (const [id, options] of cases) {
      const e = (await caught(c.runFunction(fake.appId, id, options))) as EngineError
      seen.push([e.status, functionRule(e), e.details[0]?.field])
    }
    expect(seen).toEqual([
      [400, 'function_input_invalid', '/currency'],
      [400, 'function_input_invalid', '/'],
      [400, 'function_input_invalid', '/limit'],
      [400, 'function_input_invalid', '/input'],
      [400, 'unknown_reference', '/selection/screen'],
      [403, 'denied', undefined],
      [409, 'function_not_approved', undefined],
      [404, null, undefined],
    ])
    expect(fake.functionRuns).toEqual([])
  })

  it('runFunctionAndWait reads the run until it finishes, delivers each progress update and returns the result', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.answerFunction('app.charge', (input, selection) => ({ charged: selection?.ids.length, currency: (input as { currency: string }).currency }), { progress: [{ done: 1 }, { done: 2 }] })
    const seen: unknown[] = []
    const out = await runFunctionAndWait(fake.client(), fake.appId, 'app.charge', {
      input: { currency: 'USD' },
      selection: { screen: 'app.notes', ids: [4, 5, 6] },
      onProgress: (p) => seen.push(p),
      pollMs: 1,
    })
    expect(out).toEqual({ charged: 3, currency: 'USD' })
    expect(seen).toEqual([{ done: 1 }, { done: 2 }])
    const reads = fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/runs/1'))
    expect(reads).toHaveLength(3)
  })

  it('an action that throws an error fails with its name; an interrupted one, with its reason', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.boom', { title: 'Boom' })
    fake.answerFunction('app.boom', () => {
      const e = new RangeError('too many')
      throw e
    })
    const api = functions(fake.client(), fake.appId)
    const failed = (await caught(api.runAndWait('app.boom', { pollMs: 1 }))) as FunctionRunError
    expect(failed).toBeInstanceOf(FunctionRunError)
    expect([failed.state, failed.errorName, failed.message, functionErrorName(failed)]).toEqual(['failed', 'RangeError', 'too many', 'RangeError'])

    fake.defineFunction('app.slow', { title: 'Slow' })
    fake.answerFunction('app.slow', 1, { fail: { interrupted: 'deadline' } })
    const cut = (await caught(api.runAndWait('app.slow', { pollMs: 1 }))) as FunctionRunError
    expect([cut.state, cut.reason, cut.errorName]).toEqual(['interrupted', 'deadline', null])

    fake.answerFunction('app.slow', 1, { fail: { name: 'RunnerError', message: 'runner died' } })
    const runner = (await caught(api.runAndWait('app.slow', { pollMs: 1 }))) as FunctionRunError
    expect(runner.errorName).toBe('RunnerError')
  })

  it('on abort it cancels the run in the engine and is rejected with AbortError', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.answerFunction('app.charge', 'ok', { progress: [1, 2, 3, 4, 5] })
    const controller = new AbortController()
    const promise = runFunctionAndWait(fake.client(), fake.appId, 'app.charge', { input: { currency: 'MXN' }, signal: controller.signal, pollMs: 5, onProgress: (p) => p === 2 && controller.abort() })
    const e = (await caught(promise)) as Error
    expect(e.name).toBe('AbortError')
    await new Promise((r) => setTimeout(r, 10))
    expect(fake.functionRuns[0]).toMatchObject({ state: 'interrupted', reason: 'cancelled' })
    expect(fake.requests.some((r) => r.method === 'POST' && r.path.endsWith('/runs/1/cancel'))).toBe(true)
  })

  it('aborting before the run\'s POST is answered also cancels it in the engine', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.answerFunction('app.charge', 'ok', { progress: [1, 2, 3, 4, 5] })
    const controller = new AbortController()
    const promise = runFunctionAndWait(fake.client(), fake.appId, 'app.charge', { input: { currency: 'MXN' }, signal: controller.signal, pollMs: 5 })
    controller.abort()
    const e = (await caught(promise)) as Error
    expect(e.name).toBe('AbortError')
    expect(fake.requests.some((r) => r.method === 'POST' && r.path.endsWith('/runs/1/cancel'))).toBe(true)
    expect(fake.functionRuns[0]).toMatchObject({ state: 'interrupted', reason: 'cancelled' })
  })

  it('if the engine cannot cancel, it is rejected with its error; if the run already finished, it delivers its result', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.answerFunction('app.charge', 'ok', { progress: [1, 2, 3] })
    const real = fake.client()
    const refusing = Object.create(real) as typeof real
    refusing.cancelFunctionRun = () => Promise.reject(new EngineError(403, 'permission_denied', 'denied', [{ rule: 'denied', message: 'denied' }]))
    const controller = new AbortController()
    const refused = runFunctionAndWait(refusing, fake.appId, 'app.charge', { input: { currency: 'MXN' }, signal: controller.signal, pollMs: 5 })
    controller.abort()
    const e = (await caught(refused)) as EngineError
    expect(e).toBeInstanceOf(EngineError)
    expect(e.status).toBe(403)
    expect(fake.functionRuns[0]!.state).toBe('running')

    fake.answerFunction('app.charge', 'charged', {})
    const late = Object.create(real) as typeof real
    // The run finishes in the engine just before the cancel arrives: the engine answers it as it is.
    late.cancelFunctionRun = async (app, fn, run) => {
      await real.getFunctionRun(app, fn, run)
      return real.cancelFunctionRun(app, fn, run)
    }
    const again = new AbortController()
    const finished = runFunctionAndWait(late, fake.appId, 'app.charge', { input: { currency: 'MXN' }, signal: again.signal, pollMs: 5 })
    again.abort()
    expect(await finished).toBe('charged')
    expect(fake.functionRuns[1]!.state).toBe('done')
  })

  it('getFunctionRun, cancelFunctionRun and listFunctionRuns talk to their routes', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.answerFunction('app.charge', 'ok', { progress: [1] })
    const c = fake.client()
    const run = await c.runFunction(fake.appId, 'app.charge', { input: { currency: 'MXN' } })
    expect((await c.getFunctionRun(fake.appId, 'app.charge', run.id)).progress).toBe(1)
    const cancelled = await c.cancelFunctionRun(fake.appId, 'app.charge', run.id)
    expect([cancelled.state, cancelled.reason]).toEqual(['interrupted', 'cancelled'])
    const list = await c.listFunctionRuns(fake.appId, 'app.charge')
    expect(list.map((r) => [r.id, r.state])).toEqual([[1, 'interrupted']])
    expect(list[0]).not.toHaveProperty('log')
    expect((await caught(c.getFunctionRun(fake.appId, 'app.charge', 99))) as EngineError).toMatchObject({ status: 404 })
  })

  it('a transient cut while reading the run does not mark it failed; a 403 rejects it at once', async () => {
    const fake = new FakeEngine()
    fake.defineFunction('app.charge', charge)
    fake.answerFunction('app.charge', 'ok', {})
    const real = fake.client()
    for (const [status, ok] of [[0, true], [503, true], [403, false]] as const) {
      const flaky = Object.create(real) as typeof real
      let reads = 0
      flaky.getFunctionRun = (app, fn, run) => (++reads === 1 ? Promise.reject(new EngineError(status, 'unexpected_response', 'x')) : real.getFunctionRun(app, fn, run))
      const out = runFunctionAndWait(flaky, fake.appId, 'app.charge', { input: { currency: 'MXN' }, pollMs: 1 })
      if (ok) {
        expect(await out).toBe('ok')
        expect(reads).toBe(2)
      } else {
        expect(((await caught(out)) as EngineError).status).toBe(403)
        expect(reads).toBe(1)
      }
    }
  })

  it('the reads of a long action space out gradually, never past 2 s even if pollMs is high', async () => {
    vi.useFakeTimers()
    try {
      const fake = new FakeEngine()
      fake.defineFunction('app.charge', charge)
      fake.answerFunction('app.charge', 'ok', { progress: Array.from({ length: 12 }, (_, i) => i) })
      const real = fake.client()
      const at: number[] = []
      const timed = Object.create(real) as typeof real
      timed.getFunctionRun = (app, fn, run) => {
        at.push(Date.now())
        return real.getFunctionRun(app, fn, run)
      }
      const out = runFunctionAndWait(timed, fake.appId, 'app.charge', { input: { currency: 'MXN' }, pollMs: 1000 })
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await out).toBe('ok')
      const gaps = at.slice(1).map((t, i) => t - at[i]!)
      expect(gaps[0]).toBe(1500)
      expect(Math.max(...gaps)).toBe(2000)
    } finally {
      vi.useRealTimers()
    }
  })
})
