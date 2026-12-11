import { gaugeValue } from '../../shapes'
import { Canvas, colorOf, H, W } from '../../svg'
import type { ChartProps, GaugeChart } from '../../types'

/** Gauge: a single value (the series aggregate) between `min` and `max`. No click detail. */
export default function GaugeChartView({ chart, rows, format }: ChartProps<GaugeChart>) {
  const s = chart.series[0]
  const { value, ratio } = gaugeValue(chart, rows)
  const cx = W / 2
  const cy = H - 50
  const r = Math.min(W / 2, H) - 70
  const arc = (from: number, to: number) => {
    const a0 = Math.PI * (1 + from)
    const a1 = Math.PI * (1 + to)
    const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`
    return `M${p(a0)} A${r},${r} 0 0 1 ${p(a1)}`
  }
  return (
    <Canvas label={format.text(chart.title)}>
      <path d={arc(0, 1)} fill="none" stroke="var(--border)" strokeWidth={22} />
      {ratio !== null && ratio > 0 ? <path className="gauge-value" d={arc(0, ratio)} fill="none" stroke={colorOf(s, 0)} strokeWidth={22} /> : null}
      <text className="gauge-number" x={cx} y={cy - 10} textAnchor="middle">{format.number(value, s.format)}</text>
      <text className="chart-label" x={cx - r} y={cy + 24} textAnchor="middle">{format.number(chart.min, s.format)}</text>
      <text className="chart-label" x={cx + r} y={cy + 24} textAnchor="middle">{format.number(chart.max, s.format)}</text>
    </Canvas>
  )
}
