import { aggregate, groupBy, keyOf, type ChartProps, type OwnChart } from '@villapps/base'

// A custom chart type: `app/charts/tally/Chart.tsx`, declared in a report as `type: "app.tally"`. The base finds it
// just by being here; there is no index to edit. It draws a row of marks for each value of `x`: as many as `y` adds up
// to in its rows (the query already arrives summarized, one row per group). With the column, `format.key` writes the
// name that the report's `values` gives it.
type Tally = OwnChart & { x: string; y: string }

export default function TallyChart({ chart, rows, format, onSelect }: ChartProps<Tally>) {
  const groups = [...groupBy(rows, (row) => keyOf(row[chart.x])).entries()].sort(([a], [b]) => format.compare(a, b))
  return (
    <ul className="tally">
      {groups.map(([key, list]) => {
        const count = aggregate(list, chart.y, 'sum') ?? 0
        return (
          <li key={String(key)}>
            <button type="button" onClick={() => onSelect?.({ label: format.key(key, undefined, chart.x), match: (row) => keyOf(row[chart.x]) === key })}>
              {format.key(key, undefined, chart.x)}
            </button>{' '}
            <span aria-label={format.number(count, 'integer')}>{Number.isFinite(count) ? '●'.repeat(Math.max(0, Math.round(count))) : format.number(count)}</span>
          </li>
        )
      })}
    </ul>
  )
}
