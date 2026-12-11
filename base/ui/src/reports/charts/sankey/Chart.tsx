import { useT } from '../../../i18n/I18n'
import { keyOf } from '../../data'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { sankeyLayout } from '../../layout'
import { sankey } from '../../shapes'
import { Canvas, H, PALETTE, selectable, short, W } from '../../svg'
import type { ChartProps, SankeyChart } from '../../types'

/** Sankey: bands from `source` to `target`; the same name on both sides is the same node, which is how stages chain together. */
export default function SankeyChartView({ chart, rows, format, onSelect }: ChartProps<SankeyChart>) {
  const t = useT()
  const s = chart.series[0]
  const shaped = shapeOrProblem(() => sankey(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const m = { left: 8, right: 8, top: 6, bottom: 6 }
  const layout = sankeyLayout(data.nodes, data.links, { width: W - m.left - m.right, height: H - m.top - m.bottom, nodeWidth: 12, gap: 8 })
  const color = new Map(data.nodes.map((n, i) => [n.name, PALETTE[i % PALETTE.length]!]))
  const layers = Math.max(...data.nodes.map((n) => n.layer), 0)
  // A node is the same value on both sides: it takes its name from `source` and, if it has none, from `target`.
  const nodeName = (value: string) => format.name(chart.source, value) ?? format.key(value, undefined, chart.target)
  const sideName = (value: string | null) => (value === null ? t('report.no_value') : nodeName(value))
  return (
    <>
      <Canvas label={format.text(chart.title)}>
        <g transform={`translate(${m.left},${m.top})`}>
          {layout.links.map((l, i) => {
            const a = layout.nodes.get(l.source)!
            const b = layout.nodes.get(l.target)!
            const x0 = a.x + a.w
            const x1 = b.x
            const mid = (x0 + x1) / 2
            const label = `${nodeName(l.source)} → ${nodeName(l.target)}`
            return (
              <path
                key={i}
                d={`M${x0},${l.sy} C${mid},${l.sy} ${mid},${l.ty} ${x1},${l.ty}`}
                fill="none"
                stroke={color.get(l.source)}
                strokeOpacity={0.4}
                strokeWidth={l.width}
                {...selectable(onSelect ? () => onSelect({ label, match: (r) => keyOf(r[chart.source]) === l.source && keyOf(r[chart.target]) === l.target }) : undefined)}
              >
                <title>{`${label}: ${format.number(l.value, s.format)}`}</title>
              </path>
            )
          })}
          {data.nodes.map((n) => {
            const r = layout.nodes.get(n.name)!
            const right = n.layer === layers && layers > 0
            return (
              <g key={n.name}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={color.get(n.name)}>
                  <title>{`${nodeName(n.name)}: ${format.number(n.value, s.format)}`}</title>
                </rect>
                <text className="chart-label" x={right ? r.x - 4 : r.x + r.w + 4} y={r.y + r.h / 2 + 4} textAnchor={right ? 'end' : 'start'}>{short(nodeName(n.name), 18)}</text>
              </g>
            )
          })}
        </g>
      </Canvas>
      <Notes
        items={[
          data.truncated && t('report.note.truncated', { n: chart.limit ?? 100 }),
          ...data.skipped.slice(0, 3).map((p) => t(`report.sankey.${p.signal}`, { what: `${sideName(p.source)} → ${sideName(p.target)}` })),
          data.skipped.length > 3 && t('report.sankey.more', { n: data.skipped.length - 3 }),
        ]}
      />
    </>
  )
}
