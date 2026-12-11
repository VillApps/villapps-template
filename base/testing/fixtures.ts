import type { AtomEntry, Diagnostic, FieldRule } from '../sdk'

/** A screen atom `app.notes` with the nine field types, and `app.tags` for the multiple relation. */
export const NOTE_FIELDS: FieldRule[] = [
  { name: 'title', label: { en: 'Title', es: 'Título' }, type: 'text', required: true, max: 40 },
  { name: 'status', label: { en: 'Status', es: 'Estado' }, type: 'choice', options: ['open', 'done'], default: 'open', required: true },
  { name: 'priority', label: { en: 'Priority', es: 'Prioridad' }, type: 'integer', min: 1, max: 5 },
  { name: 'cost', label: { en: 'Cost', es: 'Costo' }, type: 'decimal', decimals: 2, min: 0 },
  { name: 'due', label: { en: 'Due date', es: 'Para cuándo' }, type: 'date' },
  { name: 'remind_at', label: { en: 'Remind at', es: 'Recordar' }, type: 'datetime' },
  { name: 'pinned', label: { en: 'Pinned', es: 'Fijada' }, type: 'boolean', default: false },
  { name: 'parent', label: { en: 'Parent', es: 'Padre' }, type: 'relation', relation: { screen: 'app.notes', display: ['title'] } },
  { name: 'tags', label: { en: 'Tags', es: 'Etiquetas' }, type: 'multi_relation', relation: { screen: 'app.tags', display: ['name'] } },
]

export function atomEntry(partial: Partial<AtomEntry> & Pick<AtomEntry, 'kind' | 'id' | 'ref' | 'definition'>): AtomEntry {
  return {
    file: `app/${partial.kind}s/${partial.id.split('.')[1]}.json`,
    state: 'valid',
    granted: true,
    fingerprint: 'f1',
    ...partial,
  } as AtomEntry
}

export function defaultAtoms(): AtomEntry[] {
  return [
    atomEntry({
      kind: 'app',
      id: 'my_app',
      ref: 'app:my_app',
      file: 'app/app.json',
      definition: { kind: 'app', id: 'my_app', title: { en: 'My app', es: 'Mi app' }, language: 'en', api_version: '1.0', home: 'app.notes' } as never,
    }),
    atomEntry({
      kind: 'menu',
      id: 'app.main',
      ref: 'menu:app.main',
      definition: {
        kind: 'menu',
        id: 'app.main',
        entries: [
          { label: { en: 'Notes', es: 'Notas' }, icon: 'table', screen: 'app.notes' },
          { label: 'Setup', items: [{ label: 'Tags', screen: 'app.tags' }, { label: 'Secret', screen: 'app.secret' }] },
          { label: 'Hidden group', items: [{ label: 'Secret', screen: 'app.secret' }] },
        ],
      } as never,
    }),
    atomEntry({
      kind: 'screen',
      id: 'app.notes',
      ref: 'screen:app.notes',
      file: 'app/screens/notes/screen.json',
      definition: {
        kind: 'screen',
        id: 'app.notes',
        title: { en: 'Notes', es: 'Notas' },
        table: 'notes',
        fields: NOTE_FIELDS,
        list: {
          columns: ['id', 'title', 'status', 'priority', 'cost', 'due', 'pinned', 'parent', 'tags'],
          order: { column: 'id', dir: 'desc' },
          search: ['title'],
          totals: ['cost'],
        },
      } as never,
    }),
    atomEntry({
      kind: 'screen',
      id: 'app.tags',
      ref: 'screen:app.tags',
      file: 'app/screens/tags/screen.json',
      definition: {
        kind: 'screen',
        id: 'app.tags',
        title: 'Tags',
        table: 'tags',
        fields: [{ name: 'name', label: 'Name', type: 'text', required: true, max: 20 }],
        list: { columns: ['id', 'name'], search: ['name'] },
      } as never,
    }),
    // Not granted to the AI: it must not appear in the menu.
    atomEntry({
      kind: 'screen',
      id: 'app.secret',
      ref: 'screen:app.secret',
      granted: false,
      file: 'app/screens/secret/screen.json',
      definition: {
        kind: 'screen',
        id: 'app.secret',
        title: 'Secret',
        table: 'secret',
        fields: [{ name: 'code', label: 'Code', type: 'text' }],
        list: { columns: ['id', 'code'] },
      } as never,
    }),
  ]
}

export const brokenScreenDiagnostic: Diagnostic = {
  severity: 'error',
  file: 'app/screens/notes/screen.json',
  atom: 'screen:app.notes',
  field: '/fields/2',
  rule: 'required',
  message: 'A choice field needs "options".',
  using_last_valid: true,
}
