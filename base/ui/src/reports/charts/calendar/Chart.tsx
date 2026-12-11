import { useT } from '../../../i18n/I18n'
import { keyOf } from '../../data'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { yearGrid } from '../../layout'
import { calendar } from '../../shapes'
import { Canvas, heat, selectable } from '../../svg'
import type { CalendarChart, ChartProps } from '../../types'

const CELL = 10.5
const LEFT = 40

/** Calendar: one value per day in its place (weeks in columns); up to 2 years, the most recent. */
export default function CalendarChartView({ chart, rows, format, onSelect }: ChartProps<CalendarChart>) {
  const t = useT()
  const s = chart.series[0]
  const shaped = shapeOrProblem(() => calendar(chart, rows, format.today, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const yearHeight = CELL * 7 + 24
  const months = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(format.language, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2001, i, 1))))
  return (
    <>
      <Canvas label={format.text(chart.title)} height={yearHeight * data.years.length + 4}>
        {data.years.map((year, k) => {
          const grid = yearGrid(year, format.weekStart)
          const top = k * yearHeight + 16
          return (
            <g key={year}>
              <text className="chart-label" x={0} y={top + CELL * 3.5}>{year}</text>
              {grid.filter((d) => d.day.endsWith('-01')).map((d) => (
                <text key={d.day} className="chart-label" x={LEFT + d.week * CELL} y={top - 4}>{months[d.month]}</text>
              ))}
              {grid.map((d) => {
                const entry = data.days.get(d.day)
                return (
                  <rect
                    key={d.day}
                    x={LEFT + d.week * CELL}
                    y={top + d.weekday * CELL}
                    width={CELL - 1.5}
                    height={CELL - 1.5}
                    fill={entry ? heat(entry.value, data.min, data.max) : 'var(--bg)'}
                    stroke="var(--border)"
                    strokeWidth={0.3}
                    data-day={d.day}
                    {...selectable(entry && onSelect ? () => onSelect({ label: d.day, match: (r) => keyOf(r[chart.x], 'day', format.timeZone) === d.day }) : undefined)}
                  >
                    <title>{entry ? `${d.day}: ${format.number(entry.value, s.format)}` : d.day}</title>
                  </rect>
                )
              })}
            </g>
          )
        })}
      </Canvas>
      <Notes items={[data.truncated && t('report.calendar.years'), data.unpaintable > 0 && t('report.calendar.unpaintable', { n: data.unpaintable })]} />
    </>
  )
}

