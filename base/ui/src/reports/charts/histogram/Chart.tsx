import { useT } from '../../../i18n/I18n'
import { toNumber } from '../../data'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { histogram } from '../../shapes'
import { CategoryPlot, colorOf } from '../../svg'
import type { ChartProps, HistogramChart } from '../../types'

/** Histogram: how many rows fall in each value range, [from, to) and the last one closed at the maximum. */
export default function HistogramChartView({ chart, rows, columns, format, onSelect }: ChartProps<HistogramChart>) {
  const t = useT()
  const s = chart.series[0]
  const integer = columns.find((c) => c.name === s.y)?.type === 'integer'
  const shaped = shapeOrProblem(() => histogram(chart, rows, integer))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const labels = data.bins.map((b) => `${format.number(b.from, s.format)}–${format.number(b.to, s.format)}`)
  return (
    <>
      <CategoryPlot
        label={format.text(chart.title)}
        categories={labels}
        layers={[{ kind: 'bar', name: t('report.histogram.rows'), color: colorOf(s, 0), values: data.bins.map((b) => b.count), format: 'integer' }]}
        format={format}
        touching
        onSelect={
          onSelect
            ? (i) => {
                const b = data.bins[i]!
                onSelect({
                  label: labels[i]!,
                  match: (r) => {
                    const v = toNumber(r[s.y])
                    return v !== null && Number.isFinite(v) && v >= b.from && (b.closed ? v <= b.to : v < b.to)
                  },
                })
              }
            : undefined
        }
      />
      <Notes
        items={[
          data.nulls > 0 && t('report.histogram.nulls', { n: data.nulls }),
          data.nonNumeric > 0 && t('report.histogram.non_numeric', { n: data.nonNumeric }),
          data.widened && t('report.histogram.widened'),
        ]}
      />
    </>
  )
}
