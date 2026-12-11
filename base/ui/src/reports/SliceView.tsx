import { useT } from '../i18n/I18n'
import { byKey, Notes, ShapeProblem, shapeOrProblem } from './kit'
import { sliceAngles } from './layout'
import { Legend, useLegend } from './legend'
import { categories } from './shapes'
import { Canvas, H, PALETTE, selectable, W } from './svg'
import type { ChartProps, SliceChart } from './types'

// Pie and donut: one slice per value of `x`, from largest to smallest. A negative, empty or non-numeric slice has no area
// and is counted in a note. The legend turns slices off: the percentages are of those that remain.

export function SliceView({ chart, rows, format, onSelect, hole }: ChartProps<SliceChart> & { hole: number }) {
  const t = useT()
  const legend = useLegend()
  const shaped = shapeOrProblem(() => categories(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const s = chart.series[0]
  const values = data.values[0]!
  const usable = values.map((v, i) => (v !== null && Number.isFinite(v) && v > 0 && !legend.isHidden(sliceId(data.keys[i]!)) ? v : 0))
  const total = usable.reduce((a, b) => a + b, 0)
  const cx = W / 2
  const cy = H / 2
  const r = H / 2 - 12
  const ri = r * hole
  const point = (a: number, radius: number) => `${(cx + radius * Math.cos(a)).toFixed(2)},${(cy + radius * Math.sin(a)).toFixed(2)}`
  const angles = sliceAngles(usable)
  const slices = data.keys.map((key, i) => {
    const v = usable[i]!
    const span = angles[i]
    if (!span) return null
    const sweep = span[1] - span[0]
    const a0 = span[0]
    // A single slice almost goes all the way round: with the endpoints in the same place (to two decimals) the arc is not drawn.
    const a1 = span[0] + Math.min(sweep, Math.PI * 2 - 3e-4)
    const large = sweep > Math.PI ? 1 : 0
    const d = ri > 0
      ? `M${point(a0, r)} A${r},${r} 0 ${large} 1 ${point(a1, r)} L${point(a1, ri)} A${ri},${ri} 0 ${large} 0 ${point(a0, ri)} Z`
      : `M${cx},${cy} L${point(a0, r)} A${r},${r} 0 ${large} 1 ${point(a1, r)} Z`
    const label = format.key(key, chart.granularity, chart.x)
    return (
      <path key={i} d={d} data-from={a0} data-to={a0 + sweep} fill={PALETTE[i % PALETTE.length]} stroke="var(--surface)" strokeWidth={1} data-index={i} {...selectable(onSelect ? () => onSelect(byKey(chart.x, key, format, chart.granularity)) : undefined)}>
        <title>{`${label}: ${format.number(values[i], s.format)} (${format.number((100 * v) / total, 'percent')})`}</title>
      </path>
    )
  })
  const withoutArea = values.filter((v) => !(v !== null && Number.isFinite(v) && v > 0)).length
  return (
    <>
      <Canvas label={format.text(chart.title)}>{slices}</Canvas>
      <Legend items={data.keys.map((k, i) => ({ id: sliceId(k), name: format.key(k, chart.granularity, chart.x), color: PALETTE[i % PALETTE.length]! }))} state={legend} />
      <Notes items={[data.truncated && t('report.note.truncated', { n: data.keys.length }), withoutArea > 0 && t('report.note.without_area', { n: withoutArea })]} />
    </>
  )
}

/** How a turned-off slice is remembered. */
export const sliceId = (key: string | null): string => (key === null ? '\u0000' : `=${key}`)
