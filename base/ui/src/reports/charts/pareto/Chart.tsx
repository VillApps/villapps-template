import { useT } from '../../../i18n/I18n'
import { byKey, Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { Legend, useLegend } from '../../legend'
import { pareto } from '../../shapes'
import { CategoryPlot, colorOf, type Layer } from '../../svg'
import type { ChartProps, ParetoChart } from '../../types'
import { brushOf, useRangeZoom, ZoomBar } from '../../zoom'

/** Pareto: bars from largest to smallest (the `limit` largest and "Others") and the cumulative % line; `mark`, a rule at that %. */
export default function ParetoChartView({ chart, rows, format, onSelect }: ChartProps<ParetoChart>) {
  const t = useT()
  const s = chart.series[0]
  const shaped = shapeOrProblem(() => pareto(chart, rows, format))
  const legend = useLegend()
  const zoom = useRangeZoom('problem' in shaped ? [] : shaped.data.bars.map((b) => (b.others ? '\u0001' : b.key)))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const labels = data.bars.map((b) => (b.others ? t('report.pareto.others', { n: b.count }) : format.key(b.key, chart.granularity, chart.x)))
  const window = <T,>(list: T[]) => list.slice(zoom.from, zoom.to)
  const layers: Array<Layer & { id: string }> = [
    { id: 'value', kind: 'bar', name: format.text(s.name) || format.column(s.y), color: colorOf(s, 0), values: window(data.bars.map((b) => b.value)), format: s.format },
    { id: 'cumulative', kind: 'line', name: t('report.pareto.cumulative'), color: 'var(--chart-4)', values: window(data.cumulative), axis: 'right', format: 'percent' },
  ]
  return (
    <>
      <CategoryPlot
        label={format.text(chart.title)}
        categories={window(labels)}
        layers={layers.filter((l) => !legend.isHidden(l.id))}
        rightDomain={[0, 100]}
        rightFormat="percent"
        rightRules={chart.mark ? [chart.mark] : []}
        format={format}
        onSelect={
          onSelect
            ? (i) => {
                const b = data.bars[zoom.from + i]!
                if (!b.others) onSelect(byKey(chart.x, b.key, format, chart.granularity))
              }
            : undefined
        }
        brush={(area) => brushOf(zoom, 'x', area)}
      />
      <ZoomBar zoom={zoom} />
      <Legend items={layers} state={legend} />
      <Notes
        items={[
          data.signal && t(`report.pareto.${data.signal}`),
          data.negatives && t('report.pareto.negatives'),
        ]}
      />
    </>
  )
}
