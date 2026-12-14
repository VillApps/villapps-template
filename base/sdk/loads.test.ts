import { describe, expect, it } from 'vitest'
import type { EngineClient } from './client'
import { EngineError } from './errors'
import { loads } from './loads'

const ended = { id: 1, state: 'done' }

const withReads = (answers: Array<EngineError | typeof ended>) => {
  let reads = 0
  const client = {
    getLoadRun: async () => {
      const next = answers[Math.min(reads, answers.length - 1)]!
      reads += 1
      if (next instanceof EngineError) throw next
      return next
    },
  } as unknown as EngineClient
  return { api: loads(client, 'my_app'), reads: () => reads }
}

describe('loads · waiting for a run', () => {
  it('a transient cut (status 0 or 5xx) while reading it does not drop the wait', async () => {
    for (const status of [0, 503]) {
      const t = withReads([new EngineError(status, 'unexpected_response', 'x'), ended])
      expect(await t.api.wait('l', 1, { pollMs: 1 })).toMatchObject({ state: 'done' })
      expect(t.reads()).toBe(2)
    }
  })

  it('a permanent rejection (403) is rethrown at once', async () => {
    const t = withReads([new EngineError(403, 'unexpected_response', 'x'), ended])
    await expect(t.api.wait('l', 1, { pollMs: 1 })).rejects.toMatchObject({ status: 403 })
    expect(t.reads()).toBe(1)
  })
})
