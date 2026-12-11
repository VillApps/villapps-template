import { useState } from 'react'
import { useT } from '../../../i18n/I18n'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { linear } from '../../layout'
import { categoryColors, gantt } from '../../shapes'
import { Canvas, Legend, PALETTE, selectable, short, TONES, W } from '../../svg'
import type { ChartProps, GanttChart } from '../../types'

const WINDOW = 30
const DAY = 86_400_000

/** Gantt: one bar per row, from `from` to `to`, grouped by `lane` and colored by `category`; 30 rows at a time. */
export default function GanttChartView({ chart, rows, format, onSelect }: ChartProps<GanttChart>) {
  const t = useT()
  const [page, setPage] = useState(0)
  const shaped = shapeOrProblem(() => gantt(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const shown = data.rows.slice(page * WINDOW, (page + 1) * WINDOW)
  const pages = Math.max(1, Math.ceil(data.rows.length / WINDOW))
  const times = data.rows.flatMap((r) => [r.start, r.end]).filter((v): v is number => v !== null)
  const min = times.length ? Math.min(...times) : 0
  const max = times.length ? Math.max(...times) : DAY
  const m = { left: 140, right: 16 }
  const x = linear([min, max === min ? min + DAY : max], [m.left, W - m.right])
  const colors = chart.category ? categoryColors([...new Set(data.rows.map((r) => r.category))], chart.colors, PALETTE) : null
  const row = 20
  const height = shown.length * row + 34
  const day = (ms: number) => new Intl.DateTimeFormat(format.language, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(ms))
  return (
    <>
      {colors ? <Legend items={[...colors.entries()].map(([k, c]) => ({ name: format.key(k, undefined, chart.category), color: c }))} /> : null}
      <Canvas label={format.text(chart.title)} height={height}>
        <g className="chart-grid">
          <text x={m.left} y={height - 6}>{day(min)}</text>
          <text x={W - m.right} y={height - 6} textAnchor="end">{day(max)}</text>
        </g>
        {shown.map((r, i) => {
          const y = 4 + i * row
          const label = `${chart.lane && r.lane !== null ? `${format.key(r.lane, undefined, chart.lane)} · ` : ''}${format.key(r.label, undefined, chart.x)}`
          const start = r.start ?? min
          const end = r.signal === 'no_end' || r.signal === 'end_infinite' || r.end === null ? max : Math.max(r.end, start)
          const fill = colors ? colors.get(r.category)! : 'var(--chart-1)'
          return (
            <g key={i} data-signal={r.signal ?? undefined}>
              <text className="chart-label" x={m.left - 6} y={y + 13} textAnchor="end">{short(label, 22)}</text>
              {r.signal === 'no_start' || r.signal === 'start_infinite' ? null : (
                <rect
                  x={x(start)}
                  y={y + 3}
                  width={Math.max(x(end) - x(start), 3)}
                  height={row - 6}
                  fill={fill}
                  stroke={r.signal ? TONES.warn : 'none'}
                  strokeWidth={r.signal ? 2 : 0}
                  {...selectable(onSelect ? () => onSelect({ label, match: (row2) => row2 === r.row || (row2[chart.x] === r.row[chart.x] && row2[chart.from] === r.row[chart.from] && row2[chart.to] === r.row[chart.to]) }) : undefined)}
                >
                  <title>{`${label}: ${String(r.row[chart.from] ?? '')} → ${String(r.row[chart.to] ?? '')}${r.signal ? ` · ${t(`report.gantt.${r.signal}`)}` : ''}`}</title>
                </rect>
              )}
            </g>
          )
        })}
      </Canvas>
      {pages > 1 ? (
        <div className="chart-pager">
          <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>{t('list.previous')}</button>
          <span className="muted">{t('report.gantt.page', { page: page + 1, pages })}</span>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>{t('list.next')}</button>
        </div>
      ) : null}
      <Notes
        items={[
          data.truncated && t('report.note.truncated_rows', { n: data.rows.length }),
          data.rows.some((r) => r.signal) && t('report.gantt.signals', { n: data.rows.filter((r) => r.signal).length }),
        ]}
      />
    </>
  )
}
