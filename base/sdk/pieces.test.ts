import { describe, expect, it } from 'vitest'
import { derivedValues, distanceText, distanceUnit, expiryOf, localDay, pointOf, treeOf, turnedOn, type DeriveDeclaration } from './pieces'
import type { EngineRecord } from './types'

const record = (id: number, values: Record<string, unknown> = {}) => ({ id, created_at: '', updated_at: '', created_by: 'owner', updated_by: 'owner', ...values }) as unknown as EngineRecord

describe('screen pieces · validity', () => {
  it('expired is a day before today; expiring, from today to today plus the notice; after that, valid', () => {
    const at = (value: string, notice?: number) => expiryOf(value, { notice_days: notice }, '2026-11-28')
    expect(at('2026-11-27')).toEqual({ state: 'expired', days: -1 })
    expect(at('2026-11-28')).toEqual({ state: 'expiring', days: 0 })
    expect(at('2026-12-28')).toEqual({ state: 'expiring', days: 30 })
    expect(at('2026-12-29')).toEqual({ state: 'valid', days: 31 })
    expect(at('2026-11-29', 0)).toEqual({ state: 'valid', days: 1 })
    expect(expiryOf(null, {}, '2026-11-28')).toBeNull()
    expect(expiryOf('2026-11-27', undefined, '2026-11-28')).toBeNull()
  })

  it('the day is the local one, not the UTC one', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(localDay(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05')
  })
})

describe('screen pieces · distance', () => {
  it('is written in metres, kilometres or miles depending on its size', () => {
    expect(distanceText(347, 'km', 'en')).toBe('350 m')
    expect(distanceText(998, 'km', 'en')).toBe('1.0 km')
    expect(distanceText(2437, 'km', 'en')).toBe('2.4 km')
    expect(distanceText(25_400, 'km', 'en')).toBe('25 km')
    expect(distanceText(402, 'mi', 'en')).toBe('0.25 mi')
    expect(distanceText(8046, 'mi', 'en')).toBe('5.0 mi')
    expect(distanceText(32_187, 'mi', 'en')).toBe('20 mi')
  })

  it('miles are for the regions that use them', () => {
    expect(['en-US', 'en-GB', 'es-MX', 'es', 'en'].map(distanceUnit)).toEqual(['mi', 'mi', 'km', 'km', 'km'])
  })

  it('reads the point of a location value and rejects what is not one', () => {
    expect(pointOf('19.4,-99.1')).toEqual({ lat: 19.4, lng: -99.1 })
    expect(pointOf('19.4, -99.1, 12, 2026-01-01T00:00:00Z')).toEqual({ lat: 19.4, lng: -99.1 })
    for (const bad of ['', '19.4', '91,0', '0,181', 'a,b', ',', null, 3]) expect(pointOf(bad)).toBeNull()
  })
})

describe('screen pieces · tree', () => {
  const shape = (rows: ReturnType<typeof treeOf>) => rows.map((r) => `${'-'.repeat(r.level)}${r.record.id}${r.hasChildren ? '+' : ''}`)

  it('orders by level, and what has no parent on the page comes out as a root', () => {
    const rows = [record(1), record(2, { parent: { id: 1, label: 'x' } }), record(3, { parent: 2 }), record(4, { parent: { id: 99, label: null } }), record(5, { parent: 5 })]
    expect(shape(treeOf(rows, 'parent', new Set()))).toEqual(['1+', '-2+', '--3', '4', '5'])
    expect(shape(treeOf(rows, 'parent', new Set([1])))).toEqual(['1+', '4', '5'])
    expect(shape(treeOf(rows, 'parent', new Set([2])))).toEqual(['1+', '-2+', '4', '5'])
  })

  it('a cycle neither loses nor repeats records', () => {
    const rows = [record(1, { parent: 2 }), record(2, { parent: 1 })]
    expect(treeOf(rows, 'parent', new Set()).map((r) => r.record.id)).toEqual([1, 2])
  })
})

describe('screen pieces · suggested record', () => {
  const derive: DeriveDeclaration = {
    when: 'done',
    screen: 'app.b',
    fields: [
      { field: 'who', from: 'person' },
      { field: 'at', from: 'day' },
      { field: 'kind', value: 'follow_up' },
      { field: 'missing', from: 'empty' },
      { field: 'gone', from: 'person' },
    ],
  }

  it('only when the checkbox is turned on', () => {
    expect(turnedOn(derive, null, record(1, { done: true }))).toBe(true)
    expect(turnedOn(derive, record(1, { done: false }), record(1, { done: true }))).toBe(true)
    expect(turnedOn(derive, record(1, { done: null }), record(1, { done: true }))).toBe(true)
    expect(turnedOn(derive, record(1, { done: true }), record(1, { done: true }))).toBe(false)
    expect(turnedOn(derive, null, record(1, { done: false }))).toBe(false)
    expect(turnedOn(undefined, null, record(1, { done: true }))).toBe(false)
  })

  it('fills from the saved record or with a constant; an empty source and a reserved field propose nothing', () => {
    const base: Record<string, string> = { who: 'relation', at: 'datetime', kind: 'choice', missing: 'text' }
    const values = derivedValues(derive, record(1, { done: true, person: { id: 4, label: 'Ana' }, day: '2026-11-28', empty: null }), (f) => base[f])
    expect(values).toEqual({ who: 4, at: new Date('2026-11-28T00:00:00').toISOString(), kind: 'follow_up' })
  })
})
