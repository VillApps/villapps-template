# Un reporte: filtros, indicadores, gráficas, tablas y vistas agrupadas

«Muéstrame cuántas tareas hay abiertas y una gráfica de las tareas por estado y por riesgo.» Un reporte es una pantalla
que la base pinta a partir de una declaración: **indicadores** (una cifra que resume una columna) y **gráficas**
(21 tipos), cada uno sobre un **átomo de consulta**. No escribes código de dibujo: tres archivos, y la base encuentra el
reporte por estar ahí.

## 1. La consulta

El reporte lee solo con consultas, que el motor corre con los permisos de la IA (`own-view.md`, paso 1).
**Resume en el SQL.** Si la app no declara otra cosa, una consulta devuelve hasta 10 000 filas y 8 MiB en 5 segundos (los
tres se cambian en `app/limits.json`, `limits.md`); más allá su resultado llega cortado, y cada indicador y gráfica sobre ella lo dice en lugar de enseñar una cifra sacada de parte de las filas. Por eso una consulta
de reporte agrupa en su propio SQL (`group by`, con parámetros para acotarla) y devuelve una fila por categoría que
pinta; el reporte vuelve a sumar esas filas, así que una `sum` de conteos es el conteo. Un promedio sobre filas
resumidas no es el promedio de las filas: calcúlalo en el SQL. `scatter`, `histogram` y `box` pintan una fila por
observación: su consulta devuelve solo las columnas que piden y debe quedar bajo el tope.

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

## 2. La pantalla y su reporte

Una pantalla con `"view": "custom"` y, a su lado, un `report.ts` en lugar de un `View.tsx`:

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

Agrega una entrada de menú para `app.task_report` (`capture-screen.md`, paso 2) y guarda. El reporte aparece en la app
abierta y se mantiene al día solo: cuando alguien captura o cambia una tarea, sus cifras y gráficas cambian solas.

`defineReport` solo le da sus tipos al archivo: así `npm run check` te dice, con la línea, una opción que no existe o
que falta. Los textos que se ven (`label`, `title`, `name`, `labels`, `values`) van en el idioma de la persona, como texto o como
mapa por idioma.

## Más

- `reports-charts.md` — los 21 tipos de gráfica, qué pide cada uno y las opciones de una gráfica y del reporte
  (`granularity`, `order`, `limit`, `highlight`, `labels`, `currency`, `layout`, `values`, zoom y leyenda).
- `reports-filters.md` — la barra de filtros sobre el reporte: `period`, `choice`, `text`, `number`, `date` y `boolean`
  y los parámetros que llenan.
- `reports-tables.md` — los indicadores (una cifra), las tablas de filas y las vistas agrupadas con subtotales, con
  todas sus opciones.
- `reports-behaviour.md` — lo que la base hace por un reporte: campos reservados, problemas y señales en palabras,
  exportar, el celular, una lectura por consulta, un tipo de gráfica o un reporte en una vista propia.
