import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BASE_FIELD_TYPES, isFileFieldType, type BaseFieldType, type FieldRule, type ScreenDefinition } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { atomEntry } from '../../../testing/fixtures'
import { renderApp } from '../../../testing/render'
import { isFilterable, isSortable, OPERATORS, toFilter } from './filters'
import { buildWriteValues, readToForm, sameValue, toWriteValue } from './values'

// The newer field types in capture: the whole example screen against the fake engine.

const equipment = JSON.parse(readFileSync('base/example/app/screens/equipment/screen.json', 'utf8')) as ScreenDefinition

function engine() {
  const fake = new FakeEngine()
  fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.equipment', ref: 'screen:app.equipment', definition: equipment as never }))
  fake.setDefinition(fake.appId, { ...(fake.entry(fake.appId).definition as object), home: 'app.equipment', currency: { code: 'EUR' } })
  fake.setDefinition('app.main', { kind: 'menu', id: 'app.main', entries: [{ label: 'Equipment', screen: 'app.equipment' }] })
  return fake
}

describe('capture · newer field types', () => {
  it('creates a record with all of them, lists it with its cells and its total in the app currency', async () => {
    const fake = engine()
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: /New/ }))
    await user.type(await screen.findByLabelText(/^Name/), 'Scale')
    await user.type(await screen.findByLabelText('Barcode'), '7501031311309')
    await user.type(await screen.findByLabelText('Price'), '1234.5')
    await user.type(await screen.findByLabelText('Manual'), 'https://a.com/m')
    await user.type(await screen.findByLabelText('Place'), '19.43, -99.1')
    await user.type(await screen.findByLabelText('Tag'), '04:A2')
    await user.type(await screen.findByLabelText('Weight'), '12.5')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const row = await screen.findByRole('row', { name: /Scale/ })
    // Each cell loads separately.
    await waitFor(() => expect(row).not.toHaveTextContent('…'))
    expect(row).toHaveTextContent('7501031311309')
    expect(row).toHaveTextContent('€1,234.5')
    expect(within(row).getByRole('link', { name: 'a.com' })).toHaveAttribute('rel', 'noopener noreferrer')
    expect(row).toHaveTextContent('19.43, -99.1')
    expect(row).toHaveTextContent('12.5 kg')
    expect(screen.getByLabelText('Totals')).toHaveTextContent('€1,234.50')
    const sent = fake.requests.find((r) => r.method === 'POST' && r.path.endsWith('/records'))!.body as { values: Record<string, unknown> }
    expect(Object.keys(sent.values).sort()).toEqual(['barcode', 'manual', 'name', 'place', 'price', 'tag', 'weight'])
    expect(sent.values).toMatchObject({ price: '1234.5', place: '19.43,-99.1', weight: expect.stringMatching(/^12\.5,.*,mano,u=kg$/) })
  })

  it('the engine rejections appear next to their field, with their rule', async () => {
    const fake = engine()
    const user = userEvent.setup()
    renderApp(fake)
    await user.click(await screen.findByRole('button', { name: /New/ }))
    await user.type(await screen.findByLabelText(/^Name/), 'Scale')
    await user.type(await screen.findByLabelText('Manual'), 'http://a.com')
    await user.type(await screen.findByLabelText('Place'), '95,0')
    await user.type(await screen.findByLabelText('Weight'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    for (const rule of ['invalid_link', 'invalid_location', 'invalid_serial']) expect(await screen.findByText(rule)).toBeInTheDocument()
    expect(fake.tables.equipment ?? []).toEqual([])
  })

  it('the list offers filtering and sorting only by what the contract admits', async () => {
    const fake = engine()
    fake.insert('equipment', { name: 'Scale', price: '10.00', barcode: '7501031311309' })
    const user = userEvent.setup()
    renderApp(fake)
    await screen.findByText('1 record')
    await user.click(screen.getByRole('button', { name: /filter/i }))
    const options = within(screen.getByLabelText('Field')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Name', 'Barcode', 'Price', 'Manual', 'Tag'])
    expect(screen.queryByRole('button', { name: /^Place/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Weight/ }))
    await waitFor(() => expect(fake.requests.at(-1)!.query.get('order')).toBe('weight'))
  })

  it('each type has its operators; the amount goes as exact text', () => {
    const filterable = BASE_FIELD_TYPES.filter(isFilterable)
    expect(BASE_FIELD_TYPES.filter((b) => !filterable.includes(b))).toEqual(['multi_relation', 'location', 'reading', 'bluetooth', 'serial', 'file', 'photo', 'video', 'audio', 'scan'])
    expect(BASE_FIELD_TYPES.filter((b) => !isSortable(b))).toEqual(['multi_relation', 'location', 'file', 'photo', 'video', 'audio', 'scan'])
    expect(OPERATORS.currency).toEqual(OPERATORS.decimal)
    expect(toFilter([{ field: 'p', op: 'between', value: '١٠.50', value2: ' 20 ' }], () => 'currency')).toEqual([{ field: 'p', op: 'between', value: '10.50', value2: '20' }])
  })

  it('files pass from the record to the form and are written in their order', () => {
    const file = (id: string) => ({ id, name: id, type: 'image/png' as const, size: 1, seconds: null, thumbnail: true })
    const initial = readToForm('photo', [file('a'), file('b')] as never)
    expect(initial).toEqual([{ file: 'a' }, { file: 'b' }])
    expect(readToForm('photo', null)).toBeUndefined()
    expect(sameValue(initial, [{ file: 'a' }, { file: 'b' }])).toBe(true)
    expect(sameValue(initial, [{ file: 'b' }, { file: 'a' }])).toBe(false)
    expect(sameValue(initial, [{ file: 'a' }, { upload: 'b' }])).toBe(false)
    expect(toWriteValue('photo', [])).toEqual([])
    const fields: FieldRule[] = [{ name: 'p', label: 'P', type: 'photo' }]
    const base = (f: FieldRule) => f.type as BaseFieldType
    expect(buildWriteValues('edit', fields, base, { p: initial }, { p: initial })).toEqual({})
    expect(buildWriteValues('edit', fields, base, { p: [] }, { p: initial })).toEqual({ p: [] })
    expect(isFileFieldType('photo') && !isFileFieldType('code')).toBe(true)
  })
})
