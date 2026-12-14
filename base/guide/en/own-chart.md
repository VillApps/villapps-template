# A chart type of your own

"Show the tasks by risk as rows of dots." When none of the 21 chart types of the base (`reports-charts.md`) fits, a chart type
is a folder of your own: `app/charts/<name>/Chart.tsx`. The base finds it by its being there and it is declared in a
report as `type: "app.<name>"`. Nothing in `base/` is edited, and there is no list to add it to. The folder name starts
with a lowercase letter and uses only lowercase letters, digits and `_` (`risk_dots`, not `Risk-Dots`): a folder with
another name is not a chart type, and a report that asks for it says so with this rule.

## 1. The chart

`Chart.tsx` exports by default a component that receives `ChartProps`: `chart` (its declaration, with every option you
give it), `rows` (the rows of its query, by column name), `columns`, `format` (numbers, groups and texts in the person's
language) and, if the chart opens the detail, `onSelect`.

```tsx file=app/charts/risk_dots/Chart.tsx
import { aggregate, groupBy, keyOf, type ChartProps, type OwnChart } from '@villapps/base'

type RiskDots = OwnChart & { x: string; y: string }

export default function RiskDotsChart({ chart, rows, format, onSelect }: ChartProps<RiskDots>) {
  const groups = [...groupBy(rows, (row) => keyOf(row[chart.x])).entries()].sort(([a], [b]) => format.compare(a, b))
  return (
    <ul className="risk-dots">
      {groups.map(([key, list]) => {
        const dots = aggregate(list, chart.y, 'sum') ?? 0
        return (
          <li key={String(key)}>
            <button type="button" onClick={() => onSelect?.({ label: format.key(key, undefined, chart.x), match: (row) => keyOf(row[chart.x]) === key })}>
              {format.key(key, undefined, chart.x)}
            </button>{' '}
            <span aria-label={format.number(dots, 'integer')}>{Number.isFinite(dots) ? '●'.repeat(Math.max(0, Math.round(dots))) : format.number(dots)}</span>
          </li>
        )
      })}
    </ul>
  )
}
```

## 2. Use it in a report

```json file=app/screens/risk_dots/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.risk_dots",
  "title": { "en": "Risk dots", "es": "Puntos de riesgo" },
  "view": "custom"
}
```

```ts file=app/screens/risk_dots/report.ts
import { defineReport } from '@villapps/base'

export default defineReport({
  charts: [{ query: 'app.task_report', type: 'app.risk_dots', title: { en: 'Tasks by risk', es: 'Tareas por riesgo' }, x: 'risk', y: 'tasks' }],
})
```

The query `app.task_report` is the one of `reports.md`. Add a menu entry for `app.risk_dots` and save: the chart
appears in the open app.

## What the base does for your chart

- **Its card.** The title, reading the query, keeping it up to date, "Withheld" when the person keeps a field it reads
  from the AI, a column the query does not return (if you named it `x`, `y2`, `series[].y` and the like) and the table
  of rows behind what `onSelect` chose: all of that is the base's. Your component only draws the rows it receives.
- **Its drawing.** If you draw an `<svg>`, give it `ref={svgRef}` (also in `ChartProps`): the base can then export it as
  an image (`export.md`). A chart that draws something else has no image to export, and the base says so.
- **Its own error boundary.** If `Chart.tsx` fails to load or throws while drawing, its error shows in its card and the
  rest of the report keeps working.
- **Helpers.** From `@villapps/base`: `groupBy`, `keyOf` (the group of a value, also by `hour`, `day` or `month` in
  `format.timeZone`), `aggregate` (`sum`, `avg`, `max`, `min`, `count` as SQL does them; a value that is not a number
  makes the result `NaN`) and `toNumber` (decimals arrive as text). `format.compare` orders groups in the person's
  language. The query sums up in its SQL (`reports.md`, step 1): your chart adds up rows already grouped. A library
  of your own is fine too (`own-library.md`).
- **The name of each value.** Pass the column as the last argument, `format.key(key, undefined, chart.x)` or
  `format.cell(value, type, column)`, and you get the name the report's `values` gives that value (`reports-charts.md`);
  without the column, or for a value it does not name, the value as it is. `format.name(column, value)` gives only that
  name, or `undefined`. Compare and select by the stored value (`keyOf`), as the example does.
- **A type of yours never replaces one of the base**: the base's are named without `app.`.
