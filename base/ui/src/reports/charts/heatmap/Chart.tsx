import { useT } from '../../../i18n/I18n'
import { keyOf } from '../../data'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { heatmap } from '../../shapes'
import { Canvas, H, heat, selectable, short, W } from '../../svg'
import type { ChartProps, HeatmapChart } from '../../types'

/** Heatmap: one cell per `x` · `y2` pair, with the color of its aggregate. */
export default function HeatmapChartView({ chart, rows, format, onSelect }: ChartProps<HeatmapChart>) {
  const t = useT()
  const shaped = shapeOrProblem(() => heatmap(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const s = chart.series[0]
  const m = { top: 8, right: 10, bottom: 40, left: 100 }
  const cw = (W - m.left - m.right) / Math.max(data.xs.length, 1)
  const ch = (H - m.top - m.bottom) / Math.max(data.ys.length, 1)
  return (
    <>
      <Canvas label={format.text(chart.title)}>
        <g className="chart-axis">
          {data.xs.map((x, i) => (
            <text key={`x${i}`} x={m.left + i * cw + cw / 2} y={H - m.bottom + 16} textAnchor="middle">{short(format.key(x, undefined, chart.x), 10)}</text>
          ))}
          {data.ys.map((y, j) => (
            <text key={`y${j}`} x={m.left - 6} y={m.top + j * ch + ch / 2 + 4} textAnchor="end">{short(format.key(y, undefined, chart.y2), 14)}</text>
          ))}
        </g>
        {data.cells.map((cell, k) => {
          const x = data.xs[cell.x] ?? null
          const y = data.ys[cell.y] ?? null
          const label = `${format.key(x, undefined, chart.x)} · ${format.key(y, undefined, chart.y2)}`
          return (
            <rect
              key={k}
              x={m.left + cell.x * cw}
              y={m.top + cell.y * ch}
              width={Math.max(cw - 1, 1)}
              height={Math.max(ch - 1, 1)}
              fill={heat(cell.value, data.min, data.max)}
              {...selectable(onSelect ? () => onSelect({ label, match: (r) => keyOf(r[chart.x]) === x && keyOf(r[chart.y2]) === y }) : undefined)}
            >
              <title>{`${label}: ${format.number(cell.value, s.format)}`}</title>
            </rect>
          )
        })}
      </Canvas>
      <Notes items={[data.truncated && t('report.note.truncated_cells', { n: data.cells.length })]} />
    </>
  )
}
