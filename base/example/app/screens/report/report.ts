import { defineReport } from '@villapps/base'

// A declared report: filters, indicators, charts, a table and a grouped view over the `app.notes_for_report` query, which already summarizes in its SQL (one
// row per status, priority and month). The base finds it by being here, next to the `screen.json` with `"view": "custom"`,
// and renders it; each piece adds those rows up again and keeps itself up to date.
const notes = { query: 'app.notes_for_report' }

export default defineReport({
  labels: {
    status: { en: 'Status', es: 'Estado' },
    cost: { en: 'Cost', es: 'Costo' },
    priority: { en: 'Priority', es: 'Prioridad' },
    notes: { en: 'Notes', es: 'Notas' },
    due_month: { en: 'Month due', es: 'Mes de entrega' },
    pinned: { en: 'Pinned', es: 'Fijadas' },
  },
  // The name shown for each stored value: filters, `highlight` and ordering keep working with the value (`open`, `3`).
  values: {
    status: { open: { en: 'Open', es: 'Abierta' }, done: { en: 'Done', es: 'Hecha' } },
    priority: {
      1: { en: 'Minimal', es: 'Mínima' },
      2: { en: 'Low', es: 'Baja' },
      3: { en: 'Medium', es: 'Media' },
      4: { en: 'High', es: 'Alta' },
      5: { en: 'Urgent', es: 'Urgente' },
    },
  },
  filters: [
    { type: 'period', label: { en: 'Due', es: 'Para' }, from: 'since', to: 'until' },
    {
      type: 'choice',
      label: { en: 'Status', es: 'Estado' },
      param: 'status',
      choices: [
        { value: 'open', label: { en: 'Open', es: 'Abierta' } },
        { value: 'done', label: { en: 'Done', es: 'Hecha' } },
      ],
    },
  ],
  indicators: [
    { ...notes, label: { en: 'Notes', es: 'Notas' }, column: 'notes', aggregate: 'sum', format: 'integer' },
    { ...notes, label: { en: 'Open', es: 'Abiertas' }, column: 'notes', aggregate: 'sum', filter: { column: 'status', equals: 'open' }, format: 'integer', tone: 'alert' },
    { ...notes, label: { en: 'Total cost', es: 'Costo total' }, column: 'cost', aggregate: 'sum', format: 'currency' },
    { ...notes, label: { en: 'Pinned', es: 'Fijadas' }, column: 'pinned', aggregate: 'sum', format: 'integer' },
  ],
  charts: [
    { ...notes, type: 'bar', title: { en: 'Notes by status', es: 'Notas por estado' }, x: 'status', series: [{ y: 'notes', name: { en: 'Notes', es: 'Notas' } }], highlight: [{ equals: 'open', note: { en: 'to do', es: 'por hacer' } }] },
    { ...notes, type: 'donut', title: { en: 'Cost by status', es: 'Costo por estado' }, x: 'status', series: [{ y: 'cost', format: 'currency' }] },
    { ...notes, type: 'line', title: { en: 'Cost by month due', es: 'Costo por mes de entrega' }, x: 'due_month', granularity: 'month', series: [{ y: 'cost', format: 'currency' }] },
    { ...notes, type: 'app.tally', title: { en: 'Notes by priority', es: 'Notas por prioridad' }, x: 'priority', y: 'notes' },
  ],
  tables: [
    {
      ...notes,
      title: { en: 'Costliest groups', es: 'Grupos de más costo' },
      columns: ['status', 'priority', { column: 'due_month', format: 'date' }, { column: 'cost', format: 'currency' }],
      order: '-cost',
      limit: 10,
      highlight: [{ column: 'cost', greater_than: 1000, tone: 'warn' }],
    },
  ],
  grouped: [
    {
      ...notes,
      title: { en: 'Notes by status and priority', es: 'Notas por estado y prioridad' },
      group_by: ['status', 'priority'],
      columns: [
        { column: 'due_month', format: 'date' },
        { column: 'notes', aggregate: 'sum', format: 'integer' },
        { column: 'cost', aggregate: 'sum', format: 'currency' },
      ],
    },
  ],
})
