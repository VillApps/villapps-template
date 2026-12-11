import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import type { FieldRule, WriteValue } from '../sdk'
import { FakeEngine } from '../testing/fake-engine'
import { EngineProvider } from '../ui/src/engine/EngineContext'
import { I18nProvider } from '../ui/src/i18n/I18n'
import { FieldCell, FieldEditor, registeredFieldTypes } from '../ui/src/registry'
import { fromLocalInput, toLocalInput } from './datetime/Editor'

const here = dirname(fileURLToPath(import.meta.url))
const TYPES = ['text', 'choice', 'integer', 'decimal', 'date', 'datetime', 'boolean', 'relation', 'multi_relation', 'currency', 'code', 'location', 'reading', 'nfc', 'bluetooth', 'link', 'serial', 'file', 'photo', 'video', 'audio', 'scan']

function editorFor(field: FieldRule, initial: WriteValue | undefined, fake = new FakeEngine(), language = 'en') {
  const onChange = vi.fn()
  const view = render(
    <EngineProvider client={fake.client()} appId={fake.appId}>
      <I18nProvider language={language} appLanguage="en">
        <FieldEditor field={field} value={initial} onChange={onChange} inputId="x" />
      </I18nProvider>
    </EngineProvider>,
  )
  return { onChange, ...view }
}

describe('field types · registry by folder', () => {
  it('base types are discovered by being in their folder, with Editor and Cell', () => {
    const folders = readdirSync(here, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
    expect(folders).toEqual([...TYPES].sort())
    const registered = registeredFieldTypes()
    for (const id of TYPES) expect(registered).toContain(`base.${id}`)
    for (const id of TYPES) {
      const type = JSON.parse(readFileSync(join(here, id, 'type.json'), 'utf8'))
      expect(type).toMatchObject({ kind: 'field-type', id: `base.${id}`, base: id })
      expect(type.title.es).toBeTruthy()
      expect(type.title.en).toBeTruthy()
    }
  })
})

describe('field types · editors', () => {
  it('text: types and respects the maximum length; a long text uses an area', async () => {
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 't', label: 'T', type: 'text', max: 5 }, 'ab')
    const input = await screen.findByRole('textbox')
    expect(input).toHaveAttribute('maxlength', '5')
    await user.type(input, 'c')
    expect(onChange).toHaveBeenLastCalledWith('abc')
  })

  it('long text: text area', async () => {
    editorFor({ name: 't', label: 'T', type: 'text', max: 2000 }, '')
    expect((await screen.findByRole('textbox')).tagName).toBe('TEXTAREA')
  })

  it('choice: offers the field options and a stored value that is no longer in the list', async () => {
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 'c', label: 'C', type: 'choice', options: ['a', 'b'] }, 'z')
    const select = await screen.findByRole('combobox')
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['(none)', 'a', 'b', 'z'])
    await user.selectOptions(select, 'b')
    expect(onChange).toHaveBeenLastCalledWith('b')
  })

  it('integer: passes the typed text (the engine validates) and respects the field min and max', async () => {
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 'n', label: 'N', type: 'integer', min: 1, max: 5 }, undefined)
    const input = await screen.findByRole('spinbutton')
    expect(input).toHaveAttribute('min', '1')
    expect(input).toHaveAttribute('max', '5')
    await user.type(input, '4')
    expect(onChange).toHaveBeenLastCalledWith('4')
  })

  it('decimal: exact text, with a hint of the decimals', async () => {
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 'd', label: 'D', type: 'decimal', decimals: 3 }, '1.5')
    const input = await screen.findByRole('textbox')
    expect(input).toHaveAttribute('placeholder', 'up to 3 decimals')
    await user.type(input, '0')
    expect(onChange).toHaveBeenLastCalledWith('1.50')
  })

  it('date: delivers YYYY-MM-DD', async () => {
    const { onChange, container } = editorFor({ name: 'd', label: 'D', type: 'date' }, undefined)
    const input = await waitFor(() => {
      const el = container.querySelector('input[type=date]')
      if (!el) throw new Error('sin cargar')
      return el as HTMLInputElement
    })
    await userEvent.setup().type(input, '2026-12-15')
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15')
  })

  it('datetime: goes from the value with zone (RFC 3339) to the local control and back', () => {
    const iso = '2026-12-15T13:45:00.000Z'
    expect(new Date(fromLocalInput(toLocalInput(iso))).getTime()).toBe(new Date(iso).getTime())
    expect(fromLocalInput('')).toBe('')
    expect(toLocalInput('nope')).toBe('')
    expect(fromLocalInput(toLocalInput(iso))).toMatch(/Z$|[+-]\d\d:\d\d$/)
  })

  it('boolean: checkbox', async () => {
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 'b', label: 'B', type: 'boolean' }, false)
    await user.click(await screen.findByRole('checkbox'))
    expect(onChange).toHaveBeenLastCalledWith(true)
  })

  it('relation: searches the target screen and delivers the id', async () => {
    const fake = new FakeEngine()
    fake.insert('notes', { title: 'Alpha' })
    fake.insert('notes', { title: 'Beta' })
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 'parent', label: 'P', type: 'relation', relation: { screen: 'app.notes', display: ['title'] } }, undefined, fake)
    const select = await screen.findByRole('combobox')
    await waitFor(() => expect(select.querySelectorAll('option').length).toBe(3))
    await user.selectOptions(select, 'Beta')
    expect(onChange).toHaveBeenLastCalledWith(2)
    await user.type(screen.getByRole('searchbox'), 'alp')
    await waitFor(() => expect(select.querySelectorAll('option').length).toBe(2))
  })

  it('multi_relation: checks and unchecks records and delivers the list of ids', async () => {
    const fake = new FakeEngine()
    fake.insert('tags', { name: 'urgent' })
    fake.insert('tags', { name: 'later' })
    const user = userEvent.setup()
    const { onChange } = editorFor({ name: 'tags', label: 'T', type: 'multi_relation', relation: { screen: 'app.tags', display: ['name'] } }, [1], fake)
    await user.click(await screen.findByRole('checkbox', { name: /later/ }))
    expect(onChange).toHaveBeenLastCalledWith([1, 2])
    await user.click(screen.getByRole('checkbox', { name: /urgent/ }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('a custom type without its own Editor is edited as its base type, with the options of the field-type atom', async () => {
    const fake = new FakeEngine()
    fake.atoms.push({
      kind: 'field-type',
      id: 'app.light',
      ref: 'field-type:app.light',
      file: 'app/field-types/light/type.json',
      state: 'valid',
      granted: true,
      definition: { kind: 'field-type', id: 'app.light', title: 'Light', base: 'choice', options: ['green', 'red'] } as never,
    })
    editorFor({ name: 'risk', label: 'Risk', type: 'app.light' }, 'red', fake)
    const select = await screen.findByRole('combobox')
    await waitFor(() => expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['(none)', 'green', 'red']))
  })
})

describe('field types · cells', () => {
  const cell = (field: FieldRule, value: never, language = 'en') =>
    render(
      <EngineProvider client={new FakeEngine().client()} appId="my_app">
        <I18nProvider language={language} appLanguage="en">
          <FieldCell field={field} value={value} record={{ id: 1 } as never} />
        </I18nProvider>
      </EngineProvider>,
    )

  it('boolean in words and in the language of the person', async () => {
    cell({ name: 'b', label: 'B', type: 'boolean' }, true as never, 'es')
    expect(await screen.findByText('Sí')).toBeInTheDocument()
  })

  it('date does not shift a day because of the time zone', async () => {
    cell({ name: 'd', label: 'D', type: 'date' }, '2026-12-01' as never)
    const time = await screen.findByText(/2026/)
    expect(time).toHaveTextContent('Dec 1, 2026')
  })

  it('relation without a label (the target cannot be seen) shows the number', async () => {
    cell({ name: 'r', label: 'R', type: 'relation' }, { id: 7, label: null } as never)
    expect(await screen.findByText('#7')).toBeInTheDocument()
  })
})
