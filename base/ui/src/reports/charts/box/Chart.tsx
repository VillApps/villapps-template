import { useT } from '../../../i18n/I18n'
import { keyOf, toNumber } from '../../data'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { linear, niceScale } from '../../layout'
import { boxes } from '../../shapes'
import { Canvas, colorOf, H, selectable, short, W } from '../../svg'
import type { ChartProps, BoxChart } from '../../types'

/** Box: median, quartiles, whiskers up to the last datum within 1.5 times the interquartile range, and outliers. */
export default function BoxChartView({ chart, rows, format, onSelect }: ChartProps<BoxChart>) {
  const t = useT()
  const s = chart.series[0]
  const shaped = shapeOrProblem(() => boxes(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const m = { top: 10, right: 16, bottom: 40, left: 64 }
  const scale = niceScale(data.boxes.flatMap((b) => (b.n ? [b.min, b.max] : [])), { zero: false })
  const y = linear([scale.min, scale.max], [H - m.bottom, m.top])
  const band = (W - m.left - m.right) / Math.max(data.boxes.length, 1)
  const color = colorOf(s, 0)
  const select = (label: string, match: (r: Record<string, unknown>) => boolean) => (onSelect ? () => onSelect({ label, match }) : undefined)
  return (
    <>
      <Canvas label={format.text(chart.title)}>
        <g className="chart-grid">
          {scale.ticks.map((v) => (
            <g key={v}>
              <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} />
              <text x={m.left - 6} y={y(v) + 4} textAnchor="end">{format.number(v, s.format)}</text>
            </g>
          ))}
        </g>
        {data.boxes.map((b, i) => {
          const cx = m.left + i * band + band / 2
          const w = Math.min(band * 0.5, 60)
          const label = chart.x ? format.key(b.key, undefined, chart.x) : format.column(s.y)
          const inGroup = (r: Record<string, unknown>) => !chart.x || keyOf(r[chart.x]) === b.key
          return (
            <g key={i}>
              {chart.x ? <text className="chart-label" x={cx} y={H - m.bottom + 16} textAnchor="middle">{short(label)}</text> : null}
              {b.n > 0 ? (
                <>
                  <line className="box-whisker" x1={cx} x2={cx} y1={y(b.low)} y2={y(b.high)} stroke={color} />
                  <rect x={cx - w / 2} y={y(b.q3)} width={w} height={Math.max(y(b.q1) - y(b.q3), 1)} fill={color} fillOpacity={0.3} stroke={color} {...selectable(select(label, inGroup))}>
                    <title>{`${label} · n ${b.n} · ${format.number(b.q1, s.format)} / ${format.number(b.median, s.format)} / ${format.number(b.q3, s.format)}`}</title>
                  </rect>
                  <line x1={cx - w / 2} x2={cx + w / 2} y1={y(b.median)} y2={y(b.median)} stroke={color} strokeWidth={2} />
                  {b.outliers.map((v, k) => (
                    <circle key={k} cx={cx} cy={y(v)} r={3} fill="none" stroke={color} {...selectable(select(`${label} · ${format.number(v, s.format)}`, (r) => inGroup(r) && toNumber(r[s.y]) === v))}>
                      <title>{format.number(v, s.format)}</title>
                    </circle>
                  ))}
                </>
              ) : null}
            </g>
          )
        })}
      </Canvas>
      <Notes
        items={[
          data.truncated && t('report.note.truncated', { n: data.boxes.length }),
          ...data.boxes.filter((b) => b.outliersBelow + b.outliersAbove > b.outliers.length).map((b) => t('report.box.outliers_cut', { what: chart.x ? format.key(b.key, undefined, chart.x) : format.column(s.y), n: b.outliers.length })),
          data.boxes.some((b) => b.nulls + b.nonNumeric > 0) && t('report.box.skipped', { n: data.boxes.reduce((a, b) => a + b.nulls + b.nonNumeric, 0) }),
        ]}
      />
    </>
  )
}
