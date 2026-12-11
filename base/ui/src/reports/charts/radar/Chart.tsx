import { useT } from '../../../i18n/I18n'
import { Notes, ShapeProblem, shapeOrProblem } from '../../kit'
import { niceScale } from '../../layout'
import { Legend, useLegend } from '../../legend'
import { categories, ChartShapeError } from '../../shapes'
import { Canvas, colorOf, H, short, W } from '../../svg'
import type { CategoryChart, ChartProps } from '../../types'

/** Radar: one axis per value of `x` and one polygon per series. No click detail. */
export default function RadarChart({ chart, rows, format }: ChartProps<CategoryChart>) {
  const t = useT()
  const legend = useLegend()
  const shaped = shapeOrProblem(() => {
    if (chart.highlight) throw new ChartShapeError('invalid_option', 'highlight (radar)')
    return categories(chart, rows, format)
  })
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const n = Math.max(data.keys.length, 1)
  const scale = niceScale(data.values.filter((_, j) => !legend.isHidden(String(j))).flat())
  const cx = W / 2
  const cy = H / 2
  const r = H / 2 - 28
  const at = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n
    const k = scale.max === scale.min ? 0 : (v - scale.min) / (scale.max - scale.min)
    return [cx + r * k * Math.cos(a), cy + r * k * Math.sin(a)] as const
  }
  return (
    <>
      <Canvas label={format.text(chart.title)}>
        <g className="chart-grid">
          {scale.ticks.map((tick) => (
            <polygon key={tick} points={data.keys.map((_, i) => at(i, tick).join(',')).join(' ')} fill="none" />
          ))}
          {data.keys.map((key, i) => {
            const [x, y] = at(i, scale.max)
            return (
              <g key={i}>
                <line x1={cx} y1={cy} x2={x} y2={y} />
                <text x={cx + (x - cx) * 1.1} y={cy + (y - cy) * 1.1 + 4} textAnchor="middle">{short(format.key(key, chart.granularity, chart.x))}</text>
              </g>
            )
          })}
        </g>
        {chart.series.map((s, j) => legend.isHidden(String(j)) ? null : (
          <polygon
            key={j}
            points={data.values[j]!.map((v, i) => at(i, v !== null && Number.isFinite(v) ? v : scale.min).join(',')).join(' ')}
            fill={colorOf(s, j)}
            fillOpacity={0.2}
            stroke={colorOf(s, j)}
            strokeWidth={2}
          >
            <title>{data.keys.map((k, i) => `${format.key(k, chart.granularity, chart.x)}: ${format.number(data.values[j]![i], s.format)}`).join('\n')}</title>
          </polygon>
        ))}
      </Canvas>
      <Legend items={chart.series.map((s, j) => ({ name: s.name ? format.text(s.name) : format.column(s.y), color: colorOf(s, j) }))} state={legend} />
      <Notes items={[data.truncated && t('report.note.truncated', { n: data.keys.length })]} />
    </>
  )
}
