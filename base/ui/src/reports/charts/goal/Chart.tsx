import { useT } from '../../../i18n/I18n'
import { byKey, Notes, ShapeProblem, shapeOrProblem } from '../../kit'
import { linear, niceScale } from '../../layout'
import { Legend, useLegend } from '../../legend'
import { goal } from '../../shapes'
import { Canvas, selectable, short, TONES, W } from '../../svg'
import type { ChartProps, GoalChart } from '../../types'
import { brushOf, useRangeZoom, ZoomBar } from '../../zoom'

/** Goal against actual: for each `x`, the actual bar, the goal mark and the % of progress, with the color of its bands. */
export default function GoalChartView({ chart, rows, format, onSelect }: ChartProps<GoalChart>) {
  const t = useT()
  const shaped = shapeOrProblem(() => goal(chart, rows, format))
  const legend = useLegend()
  const zoom = useRangeZoom('problem' in shaped ? [] : shaped.data.rows.map((r) => r.key))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const s = chart.series[0]
  const row = 30
  const shown = data.rows.slice(zoom.from, zoom.to)
  const height = Math.max(row * shown.length + 30, 80)
  const scale = niceScale(shown.flatMap((r) => [legend.isHidden('actual') ? null : r.actual, legend.isHidden('goal') ? null : r.goal]))
  const m = { left: 120, right: 80 }
  const x = linear([scale.min, scale.max], [m.left, W - m.right])
  const goalName = chart.goal.name ? format.text(chart.goal.name) : format.column(chart.goal.column)
  return (
    <>
      <Canvas label={format.text(chart.title)} height={height} brush={brushOf(zoom, 'y', { x0: m.left, y0: 10, x1: W - m.right, y1: 10 + row * shown.length })}>
        {shown.map((r, i) => {
          const y = 10 + i * row
          const label = format.key(r.key, undefined, chart.x)
          const valid = r.actual !== null && Number.isFinite(r.actual)
          return (
            <g key={i} data-tone={r.tone}>
              <text className="chart-label" x={m.left - 6} y={y + 16} textAnchor="end">{short(label, 16)}</text>
              {valid && !legend.isHidden('actual') ? (
                <rect x={Math.min(x(0), x(r.actual!))} y={y + 6} width={Math.max(Math.abs(x(r.actual!) - x(0)), 1)} height={14} fill={TONES[r.tone]} {...selectable(onSelect ? () => onSelect(byKey(chart.x, r.key, format)) : undefined)}>
                  <title>{`${label} · ${format.text(s.name) || format.column(s.y)}: ${format.number(r.actual, s.format)} · ${goalName}: ${format.number(r.goal, s.format)}`}</title>
                </rect>
              ) : null}
              {!legend.isHidden('goal') && r.goal !== null && Number.isFinite(r.goal) && r.goal > 0 ? <line className="goal-mark" x1={x(r.goal)} x2={x(r.goal)} y1={y + 2} y2={y + 24} /> : null}
              <text className="chart-label" x={W - m.right + 6} y={y + 16}>{r.progress === null ? t(`report.goal.${r.signal}`) : format.number(r.progress, 'percent')}</text>
            </g>
          )
        })}
      </Canvas>
      <ZoomBar zoom={zoom} />
      <Legend items={[{ id: 'actual', name: format.text(s.name) || format.column(s.y), color: TONES.none }, { id: 'goal', name: goalName, color: 'var(--text)' }]} state={legend} />
      <Notes items={[data.truncated && t('report.note.truncated', { n: data.rows.length })]} />
    </>
  )
}
