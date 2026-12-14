import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { atomEntry } from '../../testing/fixtures'
import { FakeEngine } from '../../testing/fake-engine'
import { renderApp } from '../../testing/render'
import { EngineProvider } from './engine/EngineContext'
import { I18nProvider } from './i18n/I18n'
import { FieldCell, FieldEditor, registeredFieldTypes, resolveTypeKeys, typeKeyOfPath } from './registry'

// The own field types that "exist on disk" for these tests: they are found by being in the app's `field-types/<id>/`,
// next to those of the base (which are the real ones).
vi.mock('./fieldTypeSources', async (importOriginal) => {
  const real = await importOriginal<typeof import('./fieldTypeSources')>()
  const { createElement } = await import('react')
  return {
    editorLoaders: {
      ...real.editorLoaders,
      // With their own Editor and Cell.
      '/x/app/field-types/stars/Editor.tsx': async () => ({
        default: ({ value, onChange }: { value: unknown; onChange: (v: string) => void }) =>
          createElement('button', { type: 'button', onClick: () => onChange('4') }, `stars editor: ${String(value ?? 'none')}`),
      }),
      // Editor only (the cell falls back to that of the base type).
      '/x/app/field-types/onlyeditor/Editor.tsx': async () => ({ default: () => createElement('span', null, 'only-editor editor') }),
      // An Editor that fails to render, and one that cannot even be imported.
      '/x/app/field-types/boom/Editor.tsx': async () => ({
        default: () => {
          throw new Error('kaboom in the editor')
        },
      }),
      '/x/app/field-types/nomodule/Editor.tsx': async () => {
        throw new Error('cannot load the editor module')
      },
    },
    cellLoaders: {
      ...real.cellLoaders,
      '/x/app/field-types/stars/Cell.tsx': async () => ({ default: ({ value }: { value: unknown }) => createElement('span', null, `stars cell: ${String(value)}`) }),
      '/x/app/field-types/boom/Cell.tsx': async () => ({
        default: () => {
          throw new Error('kaboom in the cell')
        },
      }),
    },
  }
})

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})

function typeAtom(id: string, base: string, extra: Record<string, unknown> = {}) {
  const name = id.split('.')[1]!
  return atomEntry({
    kind: 'field-type',
    id,
    ref: `field-type:${id}` as never,
    file: `app/field-types/${name}/type.json`,
    definition: { kind: 'field-type', id, title: name, base, ...extra } as never,
  })
}

/** An engine with an `app.items` screen that uses an own type per field, and the menu that opens it. */
function engineWithOwnTypes() {
  const fake = new FakeEngine()
  fake.atoms.push(
    typeAtom('app.stars', 'integer', { min: 1, max: 5 }),
    typeAtom('app.onlyeditor', 'text'),
    typeAtom('app.boom', 'text'),
    typeAtom('app.nomodule', 'text'),
    typeAtom('app.plain', 'choice', { options: ['green', 'red'] }),
    atomEntry({
      kind: 'screen',
      id: 'app.items',
      ref: 'screen:app.items' as never,
      file: 'app/screens/items/screen.json',
      definition: {
        kind: 'screen',
        id: 'app.items',
        title: 'Items',
        table: 'items',
        fields: [
          { name: 'title', label: 'Title', type: 'text', required: true },
          { name: 'rating', label: 'Rating', type: 'app.stars' },
          { name: 'flaky', label: 'Flaky', type: 'app.boom' },
          { name: 'broken', label: 'Broken', type: 'app.nomodule' },
          { name: 'light', label: 'Light', type: 'app.plain' },
          { name: 'note', label: 'Note', type: 'app.onlyeditor' },
        ],
        list: { columns: ['id', 'title', 'rating', 'flaky', 'light', 'note'] },
      } as never,
    }),
  )
  ;(fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries.push({ label: 'Items', screen: 'app.items' })
  return fake
}

describe('own field types · found by being in their folder', () => {
  it('the key comes from the path: base.<id> for the base and app.<id> for the app, no matter where the folder lives', () => {
    expect(typeKeyOfPath('../../field-types/text/Editor.tsx', 'Editor')).toBe('base.text')
    expect(typeKeyOfPath('/Users/ana/app/base/field-types/text/Cell.tsx', 'Cell')).toBe('base.text')
    expect(typeKeyOfPath('/Users/ana/mi/app/field-types/stars/Editor.tsx', 'Editor')).toBe('app.stars')
    expect(typeKeyOfPath('/work/base/example/app/field-types/stars/Cell.tsx', 'Cell')).toBe('app.stars')
    expect(typeKeyOfPath('/app/field-types/stars/Editor.tsx', 'Editor')).toBe('app.stars')
    expect(typeKeyOfPath('/app/field-types/stars/Editor.tsx', 'Cell')).toBeNull()
  })

  it('the list of types comes from the folders: those of the base and the own ones, with no separate list', () => {
    const registered = registeredFieldTypes()
    for (const id of ['text', 'choice', 'integer', 'decimal', 'date', 'datetime', 'boolean', 'relation', 'multi_relation', 'currency', 'code', 'location', 'reading', 'nfc', 'bluetooth', 'link', 'serial', 'file', 'photo', 'video', 'audio', 'scan']) expect(registered).toContain(`base.${id}`)
    expect(registered).toEqual(expect.arrayContaining(['app.stars', 'app.onlyeditor', 'app.boom', 'app.nomodule']))
    expect(registered).not.toContain('app.plain') // without code of its own: there is no folder with components
  })

  it('an own type resolves to its key and, if it has no code, to the base type it is built on', () => {
    expect(resolveTypeKeys('integer', () => null)).toEqual(['base.integer'])
    expect(resolveTypeKeys('app.stars', () => 'integer')).toEqual(['app.stars', 'base.integer'])
    expect(resolveTypeKeys('app.stars', () => null)).toEqual(['app.stars'])
  })
})

describe('own field types · their Editor and Cell', () => {
  function mount(ui: React.ReactElement, fake: FakeEngine) {
    return render(
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <I18nProvider language="en" appLanguage="en">
          {ui}
        </I18nProvider>
      </EngineProvider>,
    )
  }
  const field = (type: string) => ({ name: 'f', label: 'F', type })

  it('a type with its own Editor and Cell uses them, and hands them the value and the onChange', async () => {
    const fake = engineWithOwnTypes()
    const onChange = vi.fn()
    const user = userEvent.setup()
    mount(
      <>
        <FieldEditor field={field('app.stars')} value={2} onChange={onChange} inputId="x" />
        <FieldCell field={field('app.stars')} value={3 as never} record={{ id: 1 } as never} />
      </>,
      fake,
    )
    await user.click(await screen.findByRole('button', { name: 'stars editor: 2' }))
    expect(onChange).toHaveBeenCalledWith('4')
    expect(await screen.findByText('stars cell: 3')).toBeInTheDocument()
  })

  it('an own Editor and Cell are app code: inside data-own-view; those of the base are not', async () => {
    const fake = engineWithOwnTypes()
    mount(
      <>
        <FieldEditor field={field('app.stars')} value={2} onChange={() => {}} inputId="x" />
        <FieldCell field={field('app.stars')} value={3 as never} record={{ id: 1 } as never} />
        <FieldCell field={field('app.plain')} value={'red' as never} record={{ id: 1 } as never} />
      </>,
      fake,
    )
    expect((await screen.findByRole('button', { name: 'stars editor: 2' })).closest('[data-own-view]')).not.toBeNull()
    expect((await screen.findByText('stars cell: 3')).closest('[data-own-view]')).not.toBeNull()
    // `app.plain` has no code of its own: its cell is the base `text` one.
    expect((await screen.findByText('red')).closest('[data-own-view]')).toBeNull()
  })

  it('without its own Cell the cell falls back to that of the base type; without its own Editor, the editor', async () => {
    const fake = engineWithOwnTypes()
    mount(
      <>
        <FieldEditor field={field('app.onlyeditor')} value="abc" onChange={() => {}} inputId="x" />
        <FieldCell field={field('app.onlyeditor')} value={'plain text' as never} record={{ id: 1 } as never} />
        <FieldEditor field={field('app.plain')} value="red" onChange={() => {}} inputId="y" />
        <FieldCell field={field('app.plain')} value={'red' as never} record={{ id: 1 } as never} />
      </>,
      fake,
    )
    expect(await screen.findByText('only-editor editor')).toBeInTheDocument()
    // The cell of the base `text` type writes the text; the `choice` editor, a menu with the atom's options.
    expect(await screen.findByText('plain text')).toBeInTheDocument()
    const select = await screen.findByRole('combobox')
    await waitFor(() => expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['(none)', 'green', 'red']))
  })
})

describe('own field types · a broken one does not bring down the form or the list', () => {
  it('an Editor that fails to render shows its error in its place and the form, the other fields and saving carry on', async () => {
    const spy = quiet()
    const fake = engineWithOwnTypes()
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /Items/ }))
    await user.click(await screen.findByRole('button', { name: 'New' }))
    const form = await screen.findByRole('form', { name: /New: Items/ })
    const alerts = await within(form).findAllByRole('alert')
    expect(alerts.some((a) => a.textContent?.includes('field type app.boom (Editor)') && a.textContent.includes('kaboom in the editor'))).toBe(true)
    expect(alerts.some((a) => a.textContent?.includes('field type app.nomodule (Editor)') && a.textContent.includes('cannot load the editor module'))).toBe(true)
    // The other fields work and it saves.
    expect(await within(form).findByRole('button', { name: 'stars editor: none' })).toBeInTheDocument()
    await user.type(within(form).getByLabelText(/Title/), 'Pay rent')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Record #1 saved/)).toBeInTheDocument()
    expect(fake.tables.items![0]).toMatchObject({ title: 'Pay rent' })
    // The menu is still alive.
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: /Notes/ })).toBeInTheDocument()
    spy.mockRestore()
  })

  it('a Cell that fails leaves a "!" with the reason and the rest of the list and of the cells is shown', async () => {
    const spy = quiet()
    const fake = engineWithOwnTypes()
    fake.insert('items', { title: 'First', rating: 3, flaky: 'x', light: 'red' })
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /Items/ }))
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('stars cell: 3')).toBeInTheDocument()
    expect(within(table).getByText('First')).toBeInTheDocument()
    const failed = await within(table).findByText('!')
    expect(failed).toHaveAttribute('title', expect.stringContaining('kaboom in the cell'))
    expect(await within(table).findByText('red')).toBeInTheDocument()
    spy.mockRestore()
  })
})
