# A report: filters, indicators, charts, tables and grouped views

"Show me how many tasks are open, and a chart of the tasks by status and by risk." A report is a screen that the base
draws from a declaration: **indicators** (a figure that sums up a column) and **charts** (21 types), each one over a
**query atom**. You write no drawing code: three files, and the base finds the report by its being there.

## 1. The query

The report reads only through queries, which the engine runs with the permissions of the AI (`own-view.md`, step 1).
**Summarise in the SQL.** A query returns at most 10,000 rows (and 8 MB); past that its result arrives cut, and every
indicator and chart over it says so instead of showing a figure drawn from part of the rows. So a report query groups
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

## Indicators

| Option | What it does |
|---|---|
| `query`, `params` | The query and its parameters by name. |
| `label` | The name of the figure. |
| `column`, `aggregate` | The column and how it is summed up: `sum`, `avg`, `max`, `min` or `count` (counts values present). |
| `filter` | Only the rows with `{ column, equals }`, `greater_than` or `less_than`. |
| `format` | `number` (default), `integer`, `percent` (the value is already in %) or `currency`. |
| `tone` | `normal`, `good` or `alert`: the colour of the card. |
| `note` | A short line under the figure. |

Without values, a `sum` is 0 and `avg`, `max` or `min` say "No value". A value present that is not a number makes the
figure say "Not a number": it is never skipped. `max` and `min` of a date column give the date.

## Charts

Every chart has `query` (and `params`), `type` and `title`; most have `x` (the column it groups by) and `series`
(1 to 8): `{ y, aggregate, name, color, format }`, with `aggregate` as in indicators (default `sum`) and `color` one of
`teal`, `sage`, `amber` or `terracotta` (without it the palette picks one per series).

| `type` | Needs | Notes |
|---|---|---|
| `bar`, `horizontal_bar` | `x` + series | `stack: true` stacks; `stack: 'percent'` stacks to 100 % |
| `line`, `area` | `x` + series | `area` takes `stack` too |
| `pie`, `donut`, `funnel` | `x` + ONE series | largest first |
| `combo` | `x` + series with `shape` (`bar`/`line`) and `axis` (`left`/`right`) | two axes |
| `scatter` | numeric `x` + series without `aggregate` | one point per row |
| `radar` | `x` + series | one axis per value of `x` |
| `gauge` | `min` + `max` + ONE series; no `x` | a single value |
| `heatmap` | `x` + `y2` + ONE series | a cell per pair |
| `waterfall` | `x` + `steps` + ONE series (`sum`/`count`) | `steps`: values of `x` and `{ total: "<label>" }` |
| `pareto` | `x` + ONE series (`sum`/`count`) | largest first + cumulative %; `limit` = the N largest + Others; `mark` (1 to 99) |
| `goal` | `x` + `goal: { column, aggregate }` + ONE series | progress against the goal; `bands` (one or two, in % of the goal) |
| `histogram` | ONE series without `aggregate`; no `x` | `bins` (2 to 100) or `width`; without them, automatic |
| `box` | ONE series without `aggregate`; `x` optional | median, quartiles, whiskers at 1.5 × IQR and outliers; up to 50 boxes |
| `gantt` | `x` + `from` + `to` (dates); no `series` | `lane` and `category` optional; `colors: [{ value, color }]` |
| `treemap` | `x` + `levels` (1 or 2) + ONE series (`sum`/`count`) | a click goes one level down |
| `sankey` | `source` + `target` + ONE series (`sum`/`count`); no `x` | the same name on both sides is the same node |
| `calendar` | `x` (a date) + ONE series (`sum`/`count`/`avg`) | one value per day; `period`: `2026`, `"2026-03"`, `"2026-Q3"` or two dates |

Other options: `granularity` (`hour`, `day` or `month`) groups a date column without touching the SQL (bar,
horizontal_bar, line, area, combo, pareto, pie, donut), in the time zone of the person looking (a `date` stays as it was
stored); `order` names a column (`x` or the `y` of a series, `-` in front for largest first); `limit` caps the
categories (1 to 5000, default 1000; sankey 100 by default; box up to 50); `detail: false` turns off the click that
lists the rows behind a mark (up to 500; gauge and radar have none). The calendar starts the week on the day the
person's language uses.

On the report: `labels` gives the name shown for each column, `currency` the ISO 4217 code of the `currency` format
(without it, amounts go with two decimals and no symbol), and `layout` the rows of the grid, each with 1 to 3 indexes
of `charts` (default: one chart takes the whole width; several go two by two).

`values` gives the name shown for each stored value, by column: `{ risk: { high: { en: 'High', es: 'Alto' } } }`, for an
option stored as a code. Charts (axes, legends, tooltips and notes), tables, grouped views, the detail of a click and
the options of a `choice` filter read from a query write that name, in the person's language; a value it does not name,
and a date grouped by `granularity`, show as they are. The value is compared as text (`1`, `true`). It only changes
what is written: `highlight`, the `filter` of an indicator, `steps`, `colors`, what a filter sends and the order of
categories and groups keep using the stored value, and so do the data files that are exported (the PDF, print and the
image of a chart do carry the name).

To read them better, `bar`, `horizontal_bar`, `line`, `area`, `combo`, `waterfall`, `pareto`, `goal` and `scatter` have
**zoom** (drag over the drawing, Ctrl or ⌘ with the wheel, or its buttons), and the **legend** of the ones with several
series or slices turns each one off and on (not at 100 % nor in gantt). There is nothing to declare.

`highlight` (bar, horizontal_bar, line, area, combo) **highlights** the categories that meet a rule: `{ equals }` looks
at the value of `x`; with `column` (the `y` of a series) `greater_than` and `less_than` work too. `tone` is `bad`
(default), `warn` or `good`, and `note` a short text next to the value. The first rule that is met wins.

## Filters

`filters` is a bar over the whole report. Each control fills **a parameter that the queries declare**: the base sends
it to every piece whose query has it and, in the others, says that filter does not narrow them. An empty control sends
nothing, so the SQL makes it optional (`$1::date is null or …`). A parameter that no query of the report declares is
said on the report.

| `type` | Options | Notes |
|---|---|---|
| `period` | `from`, `to` (parameters; one is enough), `presets`, `time`, `default` | Both days are included. Without `presets` the twelve named periods are offered (`today`, `yesterday`, `last_7_days`, `last_30_days`, `this_week`, `last_week`, `this_month`, `last_month`, `this_quarter`, `last_quarter`, `this_year`, `last_year`); `[]` leaves only the dates. On a `datetime` parameter it runs from the start of the first day to the last instant of the last one, in the time zone of the person looking. |
| `choice` | `param` + `choices` or `options: { query, column, label }`, `default` | One of a declared list, or of the rows of a query. |
| `text`, `number`, `date` | `param`, `default` | What is typed applies when typing stops or with Enter. `text` arrives as it is. |
| `boolean` | `param`, `default` | Yes, no or all. |

## Tables and grouped views

`tables` shows rows of a query: `columns` (names, or `{ column, label, format, align, wrap }`, with `format` as in
indicators, `date` or `datetime`), `order` (any column, `-` in front for largest first), `limit` (20 rows by default, up
to 5000; how many there are is said below), `highlight` (rules with `column`; `row: true` tints the row) and `note`, a
line at the foot.

`grouped` gathers rows in levels that open and close, with subtotals in each one and the grand total: `group_by` (1 to 5
columns), `granularity` per date column, `open_levels` (levels open at the start, 1 by default), `columns` (like those
of a table, plus `aggregate` to sum it up, `band` and `visible`), `bands` (`{ name, label, color }`, over the header),
`order` (a column with an aggregate or one of `group_by`), `limit` (detail rows: 1000 by default, up to 5000; subtotals
always count them all), `detail: false` and `highlight`. Each header sorts with a click. A subtotal adds up what arrived
from the query: the caps of the query are those of step 1.

## What the base does for a report

- **What is not shared is not shown.** If the person keeps from the AI a field that a query reads, every piece
  (indicator, chart, table or grouped view) over that query says "Withheld" with the field, never a 0 or an empty chart; the rest of the report works. When
  the person shares it again, the figures appear by themselves.
- **One query, one permission.** Every piece over a query is withheld together when one field it reads is. Put a field
  the person may keep (a cost, a salary) in a query of its own: the rest of the report keeps working without it.
- **Problems in words, in their place.** A column the query does not return, an `order` that is not a series, an
  unknown type or an option out of range (a `limit` of 0, a `period` like `"2026-13"`, `bins` of 1) is said in its
  card, naming it; the other cards keep working. An unknown `currency` or a `layout` that names a chart that does not
  exist, repeats one or leaves one out is said on the report.
- **Signals, not invented numbers.** A total of zero, a goal of zero, a value that is not a number or a cycle in a
  sankey is said under its chart.
- **Its export buttons.** PDF, print, the data of each piece of the queries in `exports` and the PNG of each chart, for
  whoever may export: `export.md`.
- **On the phone too**, from the published page, without exporting or printing: `own-view.md`.
- **One read per query.** Pieces over the same query and parameters share one read.

A chart type the base does not bring is a folder of your own: `own-chart.md`. To put a report inside a view of your own,
`<Report report={…} />` from `@villapps/base` draws the same thing; `actions` and `pieceActions` are the slots
where you put buttons next to the title of the report and of each piece (they receive its query, its parameters and, in
a chart, its `svg`).
