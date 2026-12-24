import { useState } from 'react'
import { useT } from '../../../i18n/I18n'
import { toNumber } from '../../data'
import { linear, niceScale } from '../../layout'
import { Legend, useLegend } from '../../legend'
import { Notes } from '../../kit'
import { scatter } from '../../shapes'
import { Canvas, colorOf, H, selectable, W } from '../../svg'
import type { ChartProps, ScatterChart } from '../../types'
import { scaledWindow, ZoomBar2D, ZOOM_MIN, type Window2D } from '../../zoom'

/** Scatter: one point per row, numeric `x` against the `y` of each series, without aggregating. */
export default function ScatterChartView({ chart, rows, format, onSelect }: ChartProps<ScatterChart>) {
  const t = useT()
  const legend = useLegend()
  const [zoom, setZoom] = useState<Window2D | null>(null)
  const { points, truncated } = scatter(chart, rows, format)
  const all = points.flatMap((list, j) => (legend.isHidden(String(j)) ? [] : list))
  const fx = niceScale(all.map((p) => p[0]), { zero: false })
  const fy = niceScale(all.map((p) => p[1]), { zero: false })
  const full: Window2D = { x: [fx.min, fx.max], y: [fy.min, fy.max] }
  // When zoomed, the axes are the range as is and the round tick marks that fit in it.
  const axis = (range: [number, number], base: { min: number; max: number; ticks: number[] }) => {
    if (!zoom) return base
    const ticks = niceScale(range, { zero: false }).ticks.filter((v) => v >= range[0] && v <= range[1])
    return { min: range[0], max: range[1], ticks }
  }
  const sx = axis(zoom?.x ?? full.x, fx)
  const sy = axis(zoom?.y ?? full.y, fy)
  const inside = (px: number, py: number) => px >= sx.min && px <= sx.max && py >= sy.min && py <= sy.max
  const m = { top: 10, right: 16, bottom: 36, left: 64 }
  const x = linear([sx.min, sx.max], [m.left, W - m.right])
  const y = linear([sy.min, sy.max], [H - m.bottom, m.top])
  const at = (s: { min: number; max: number }, part: number) => s.min + (s.max - s.min) * part
  const xName = format.column(chart.x)
  return (
    <>
      <Canvas
        label={format.text(chart.title)}
        brush={{
          axis: 'xy',
          area: { x0: m.left, y0: m.top, x1: W - m.right, y1: H - m.bottom },
          onBrush: (b) => setZoom({ x: [at(sx, b.x[0]), at(sx, b.x[1])], y: [at(sy, 1 - b.y[1]), at(sy, 1 - b.y[0])] }),
          onWheel: (dir, p) => {
            const next = scaledWindow({ x: [sx.min, sx.max], y: [sy.min, sy.max] }, dir === 'in' ? 0.5 : 2, { x: p.x, y: 1 - p.y })
            setZoom(dir === 'out' && next.x[0] <= full.x[0] && next.x[1] >= full.x[1] && next.y[0] <= full.y[0] && next.y[1] >= full.y[1] ? null : next)
          },
        }}
      >
        <g className="chart-grid">
          {sy.ticks.map((v) => (
            <g key={`y${v}`}>
              <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} />
              <text x={m.left - 6} y={y(v) + 4} textAnchor="end">{format.number(v, chart.series[0]?.format)}</text>
            </g>
          ))}
          {sx.ticks.map((v) => (
            <text key={`x${v}`} x={x(v)} y={H - m.bottom + 16} textAnchor="middle">{format.number(v)}</text>
          ))}
        </g>
        {points.map((list, j) =>
          legend.isHidden(String(j)) ? null : list.map(([px, py, row], i) => !inside(px, py) ? null : (
            <circle
              key={`${j}-${i}`}
              cx={x(px)}
              cy={y(py)}
              r={4}
              fill={colorOf(chart.series[j], j)}
              fillOpacity={0.75}
              {...selectable(onSelect ? () => onSelect({ label: `${xName} ${format.number(px)}`, match: (r) => r === row || (toNumber(r[chart.x]) === px && toNumber(r[chart.series[j]!.y]) === py) }) : undefined)}
            >
              <title>{`${xName}: ${format.number(px)} · ${chart.series[j]!.name ? format.text(chart.series[j]!.name) : format.column(chart.series[j]!.y)}: ${format.number(py, chart.series[j]!.format)}`}</title>
            </circle>
          )),
        )}
      </Canvas>
      {all.length >= ZOOM_MIN || zoom ? <ZoomBar2D window={zoom} full={full} onChange={setZoom} /> : null}
      <Legend items={chart.series.map((s, j) => ({ name: s.name ? format.text(s.name) : format.column(s.y), color: colorOf(s, j) }))} state={legend} />
      <Notes items={[truncated && t('report.note.truncated_rows', { n: chart.limit ?? 1000 })]} />
    </>
  )
}
