import { useT } from '../../../i18n/I18n'
import { keyOf } from '../../data'
import { Notes } from '../../kit'
import { waterfall } from '../../shapes'
import { CategoryPlot, TONES } from '../../svg'
import type { ChartProps, WaterfallChart } from '../../types'
import { brushOf, useRangeZoom, ZoomBar } from '../../zoom'

/**
 * Waterfall: from one amount to another step by step. Each data step goes up or down from the running total; a total is
 * worth what has accumulated up to that point (it is not a row, so it does not disappear when filtering); whatever is not in
 * `steps` goes in a single "outside the steps" step.
 */
export default function WaterfallChartView({ chart, rows, format, onSelect }: ChartProps<WaterfallChart>) {
  const t = useT()
  const s = chart.series[0]
  const steps = waterfall(chart, rows)
  // A data step is named with the name that `values` gives to its `x` value; a total, with its own.
  const stepName = (p: (typeof steps)[number]) => (p.kind === 'data' && p.label !== null ? format.key(p.label, undefined, chart.x) : p.label)
  const labels = steps.map((p) => (p.kind === 'outside' ? t('report.waterfall.outside') : stepName(p) ?? t('report.no_value')))
  const zoom = useRangeZoom(steps.map((p, i) => `${i}:${p.label ?? ''}`))
  const window = <T,>(list: T[]) => list.slice(zoom.from, zoom.to)
  const firstData = steps.findIndex((p) => p.kind === 'data')
  const colors = steps.map((p, i) =>
    p.kind === 'total' || (chart.start_total && i === firstData) ? 'var(--chart-1)' : p.kind === 'outside' ? TONES.none : (p.value ?? 0) >= 0 ? TONES.good : TONES.bad,
  )
  const values = steps.map((p) => (p.from === null || p.to === null ? null : ([p.from, p.to] as [number, number])))
  const tips = steps.map((p, i) => `${labels[i]}: ${format.number(p.kind === 'total' ? p.to : p.value, s.format)}`)
  return (
    <>
      <CategoryPlot
        label={format.text(chart.title)}
        categories={window(labels)}
        layers={[{ kind: 'range', name: format.text(s.name) || format.column(s.y), color: 'var(--chart-1)', values: window(values), colors: window(colors), tips: window(tips), format: s.format }]}
        format={format}
        onSelect={
          onSelect
            ? (i) => {
                const p = steps[zoom.from + i]!
                if (p.kind !== 'data') return
                onSelect({ label: labels[zoom.from + i]!, match: (r) => keyOf(r[chart.x]) === p.label })
              }
            : undefined
        }
        brush={(area) => brushOf(zoom, 'x', area)}
      />
      <ZoomBar zoom={zoom} />
      <Notes
        items={[
          ...steps.filter((p) => p.empty).map((p) => t('report.waterfall.empty_step', { what: stepName(p) ?? '' })),
          steps.some((p) => p.nonNumeric) && t('report.signal.non_numeric', { what: labels[steps.findIndex((p) => p.nonNumeric)]! }),
        ]}
      />
    </>
  )
}
