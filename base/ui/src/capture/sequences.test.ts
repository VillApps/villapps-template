import { describe, expect, it } from 'vitest'
import { alreadyRead, alreadyUpdated, currentStep, recordFound, roundSaved, runnableSteps, startRun, stepDone, type Run } from './sequences'

const seq = (extra = {}) => ({ id: 's', name: 'S', steps: ['code', 'note'], ...extra })
const create = (extra = {}) => startRun(seq(extra), 'create', ['code', 'note'], ['code'])
const update = (extra = {}, steps = ['code', 'note']) => startRun(seq(extra), 'update', steps, ['code'])

describe('capture sequences · pure runner', () => {
  it('the steps run in order and the round ends in the form, or saves by itself if so declared', () => {
    let run = create()
    expect(currentStep(run)).toBe('code')
    run = stepDone(run, 'captured')
    expect(currentStep(run)).toBe('note')
    run = stepDone(run, 'skipped')
    expect(run.phase).toBe('form')
    expect(currentStep(run)).toBeNull()
    expect(stepDone(stepDone(create({ at_end: 'save' }), 'captured'), 'captured').phase).toBe('save')
  })

  it('with `keep`, the first round always goes through the form and the following ones save by themselves', () => {
    const first = stepDone(stepDone(create({ at_end: 'save', in_series: true, keep: ['place'] }), 'captured'), 'captured')
    expect(first.phase).toBe('form')
    const { saved, next } = roundSaved(first, { code: 'A', place: 'Dock', note: 'x' })
    expect(saved).toBe(1)
    expect(next).toMatchObject({ round: 2, saved: 1, step: 0, phase: 'step', kept: { place: 'Dock' } })
    expect(alreadyRead(next!, 'A')).toBe(true)
    expect(alreadyRead(next!, 'B')).toBe(false)
    expect(stepDone(stepDone(next!, 'captured'), 'captured').phase).toBe('save')
  })

  it('a round in which nothing was captured does not save by itself', () => {
    expect(stepDone(stepDone(create({ at_end: 'save' }), 'skipped'), 'skipped').phase).toBe('form')
  })

  it('without a series there is no next round', () => {
    expect(roundSaved(create(), { code: 'A' })).toEqual({ saved: 1, next: null })
  })

  it('update: the first step only searches, and with nothing else to write it ends in the form', () => {
    const found = recordFound(update({ at_end: 'save' }), 7)
    expect(found).toMatchObject({ recordId: 7, step: 1, captured: 0 })
    expect(currentStep(found)).toBe('note')
    expect(recordFound(found, 8)).toBe(found)
    expect(recordFound(update({ at_end: 'save' }, ['code']), 7).phase).toBe('form')
    const second: Run = { ...update({ at_end: 'save', keep: ['place'] }, ['code']), round: 2, kept: { place: 'Dock' } }
    expect(recordFound(second, 7).phase).toBe('save')
  })

  it('update in a series: copies only what was touched in the first round and remembers the records, not the codes', () => {
    const first = recordFound(update({ in_series: true, keep: ['place', 'area'] }), 7)
    const next = roundSaved(first, { place: 'Dock', area: 'North' }, ['place']).next!
    expect(next.kept).toEqual({ place: 'Dock' })
    expect(next.read).toEqual([])
    expect(alreadyUpdated(next, 7)).toBe(true)
    expect(roundSaved(recordFound(next, 8), { place: 'Other', area: 'South' }, ['area']).next!.kept).toEqual({ place: 'Dock' })
  })

  it('the steps this computer does not capture are skipped and left for the form; reserved ones are not named', () => {
    const types: Record<string, string> = { code: 'code', weight: 'reading', paper: 'scan', secret: 'text', note: 'text' }
    expect(runnableSteps(seq({ steps: ['code', 'weight', 'paper', 'secret', 'note'] }), (f) => types[f], new Set(['secret']))).toEqual({ run: ['code', 'note'], left: ['weight', 'paper'] })
  })
})
