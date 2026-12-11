import { useT } from '../../../i18n/I18n'
import { byKey, Notes, ShapeProblem, shapeOrProblem } from '../../kit'
import { Legend, useLegend } from '../../legend'
import { categories } from '../../shapes'
import { sliceId } from '../../SliceView'
import { Canvas, H, PALETTE, selectable, W } from '../../svg'
import type { ChartProps, SliceChart } from '../../types'

/** Funnel: one band per stage (value of `x`), from largest to smallest, with width proportional to its value. */
export default function FunnelChart({ chart, rows, format, onSelect }: ChartProps<SliceChart>) {
  const t = useT()
  const legend = useLegend()
  const shaped = shapeOrProblem(() => categories(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const full = shaped.data
  const color = new Map(full.keys.map((k, i) => [k, PALETTE[i % PALETTE.length]!]))
  const on = full.keys.map((k, i) => ({ key: k, value: full.values[0]![i]! })).filter((e) => !legend.isHidden(sliceId(e.key)))
  const data = { keys: on.map((e) => e.key), truncated: full.truncated }
  const values = on.map((e) => e.value)
  const s = chart.series[0]
  const max = Math.max(...values.map((v) => (v !== null && Number.isFinite(v) ? v : 0)), 0) || 1
  const n = data.keys.length
  const band = (H - 8) / Math.max(n, 1)
  const width = (v: number | null) => ((v !== null && Number.isFinite(v) && v > 0 ? v : 0) / max) * (W - 220)
  const cx = 110 + (W - 220) / 2
  return (
    <>
      <Canvas label={format.text(chart.title)}>
        {data.keys.map((key, i) => {
          const top = width(values[i]!)
          const bottom = i + 1 < n ? width(values[i + 1]!) : top * 0.6
          const y = 4 + i * band
          const label = format.key(key, chart.granularity, chart.x)
          return (
            <g key={i}>
              <path
                d={`M${cx - top / 2},${y} L${cx + top / 2},${y} L${cx + bottom / 2},${y + band - 2} L${cx - bottom / 2},${y + band - 2} Z`}
                fill={color.get(key)}
                data-index={i}
                {...selectable(onSelect ? () => onSelect(byKey(chart.x, key, format, chart.granularity)) : undefined)}
              >
                <title>{`${label}: ${format.number(values[i], s.format)}`}</title>
              </path>
              <text className="chart-label" x={8} y={y + band / 2 + 4}>{label}</text>
              <text className="chart-label" x={W - 8} y={y + band / 2 + 4} textAnchor="end">{format.number(values[i], s.format)}</text>
            </g>
          )
        })}
      </Canvas>
      <Legend items={full.keys.map((k) => ({ id: sliceId(k), name: format.key(k, chart.granularity, chart.x), color: color.get(k)! }))} state={legend} />
      <Notes items={[data.truncated && t('report.note.truncated', { n: full.keys.length })]} />
    </>
  )
}
