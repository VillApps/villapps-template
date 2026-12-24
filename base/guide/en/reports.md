# A report: filters, indicators, charts, tables and grouped views

"Show me how many tasks are open, and a chart of the tasks by status and by risk." A report is a screen that the base
draws from a declaration: **indicators** (a figure that sums up a column) and **charts** (21 types), each one over a
**query atom**. You write no drawing code: three files, and the base finds the report by its being there.

## 1. The query

The report reads only through queries, which the engine runs with the permissions of the AI (`own-view.md`, step 1).
**Summarise in the SQL.** Unless the app declares otherwise, a query returns up to 10,000 rows and 8 MiB in 5 seconds (all three
change in `app/limits.json`, `limits.md`); past that its result arrives cut, and every indicator and chart over it says so instead of showing a figure drawn from part of the rows. So a report query groups
in its own SQL (`group by`, with parameters to narrow it) and returns one row per category it draws; the report adds
those rows up again, so a `sum` of counts is the count. An average over summarised rows is not the average of the
rows: compute it in the SQL. `scatter`, `histogram` and `box` draw one row per observation: their query returns just
the columns they need and must stay under the cap.

```json file=app/queries/task_report.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.task_report",
  "title": { "en": "Tasks for the report", "es": "Tareas para el reporte" },
  "description": { "en": "Tasks counted by status and risk: one row per pair.", "es": "Las tareas contadas por estado y riesgo: una fila por par." },
  "sql": "select status, coalesce(risk, '') as risk, count(*) as tasks from tasks where ($1::date is null or created_at >= $1) and ($2::date is null or created_at < $2::date + 1) and ($3::text is null or risk = $3) group by status, coalesce(risk, '')",
  "params": [
    {
      "name": "since",
      "type": "date",
      "description": { "en": "Only tasks created since this day; without it, every task.", "es": "Solo las tareas creadas desde este día; sin él, todas." }
    },
    {
      "name": "until",
      "type": "date",
      "description": { "en": "Only tasks created up to this day.", "es": "Solo las tareas creadas hasta este día." }
    },
    {
      "name": "risk",
      "type": "text",
      "description": { "en": "Only tasks with this risk.", "es": "Solo las tareas con este riesgo." }
    }
  ]
}
```

## 2. The screen and its report

A screen with `"view": "custom"`, and next to it a `report.ts` instead of a `View.tsx`:

```json file=app/screens/task_report/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.task_report",
  "title": { "en": "Task report", "es": "Reporte de tareas" },
  "description": { "en": "Open tasks at a glance.", "es": "Las tareas abiertas de un vistazo." },
  "view": "custom",
  "exports": ["app.task_report"]
}
```

```ts file=app/screens/task_report/report.ts
import { defineReport } from '@villapps/base'

const tasks = { query: 'app.task_report' }

export default defineReport({
  labels: { status: { en: 'Status', es: 'Estado' }, risk: { en: 'Risk', es: 'Riesgo' }, tasks: { en: 'Tasks', es: 'Tareas' } },
  values: { risk: { low: { en: 'Low', es: 'Bajo' }, high: { en: 'High', es: 'Alto' } } },
  filters: [
    { type: 'period', label: { en: 'Created', es: 'Creadas' }, from: 'since', to: 'until', default: 'this_year' },
    {
      type: 'choice',
      label: { en: 'Risk', es: 'Riesgo' },
      param: 'risk',
      choices: [
        { value: 'low', label: { en: 'Low', es: 'Bajo' } },
        { value: 'high', label: { en: 'High', es: 'Alto' } },
      ],
    },
  ],
  indicators: [
    { ...tasks, label: { en: 'Tasks', es: 'Tareas' }, column: 'tasks', aggregate: 'sum', format: 'integer' },
    {
      ...tasks,
      label: { en: 'Open', es: 'Abiertas' },
      column: 'tasks',
      aggregate: 'sum',
      filter: { column: 'status', equals: 'open' },
      format: 'integer',
      tone: 'alert',
    },
  ],
  charts: [
    { ...tasks, type: 'bar', title: { en: 'Tasks by status', es: 'Tareas por estado' }, x: 'status', series: [{ y: 'tasks' }], highlight: [{ equals: 'open', tone: 'warn' }] },
    { ...tasks, type: 'donut', title: { en: 'Tasks by risk', es: 'Tareas por riesgo' }, x: 'risk', series: [{ y: 'tasks' }] },
    {
      ...tasks,
      type: 'heatmap',
      title: { en: 'Status and risk', es: 'Estado y riesgo' },
      x: 'status',
      y2: 'risk',
      series: [{ y: 'tasks' }],
    },
  ],
  tables: [{ ...tasks, title: { en: 'Largest groups', es: 'Los grupos mayores' }, columns: ['status', 'risk', 'tasks'], order: '-tasks', limit: 10 }],
  grouped: [
    {
      ...tasks,
      title: { en: 'By status and risk', es: 'Por estado y riesgo' },
      group_by: ['status', 'risk'],
      columns: [{ column: 'tasks', aggregate: 'sum', format: 'integer' }],
      detail: false,
    },
  ],
})
```

Add a menu entry for `app.task_report` (`capture-screen.md`, step 2) and save. The report appears in the open app and
keeps itself up to date: when anyone captures or edits a task, its figures and charts change by themselves.

`defineReport` only gives the file its types: `npm run check` then tells you, with the line, an option that does not
exist or is missing. The texts that are seen (`label`, `title`, `name`, `labels`, `values`) go in the person's language, as a
text or as a map by language.

## More

- `reports-charts.md` — the 21 chart types, what each needs, and the options of a chart and of the report
  (`granularity`, `order`, `limit`, `highlight`, `labels`, `currency`, `layout`, `values`, zoom and legend).
- `reports-filters.md` — the filter bar over the report: `period`, `choice`, `text`, `number`, `date` and `boolean` and
  the parameters they fill.
- `reports-tables.md` — indicators (one figure), tables of rows and grouped views with subtotals, with all their
  options.
- `reports-behaviour.md` — what the base does for a report: withheld fields, problems and signals in words, export, the
  phone, one read per query, a chart type or a report in a view of your own.
