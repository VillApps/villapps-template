import { useMemo } from 'react'
import { useT } from '../i18n/I18n'
import { chartMarks, type Mark } from './highlight'
import { byKey, HighlightNotes, Notes, ShapeProblem, shapeOrProblem } from './kit'
import { Legend, useLegend } from './legend'
import { categories, percentStack, type PercentSignal } from './shapes'
import { CategoryPlot, colorOf, type Layer } from './svg'
import type { CategoryChart, ChartProps, ComboChart, Series } from './types'
import { brushOf, useRangeZoom, ZoomBar } from './zoom'

// Bars, horizontal bars, lines, areas and combo: one category per value of `x` and one layer per series. The legend
// turns series off and zoom trims categories; at 100 % the legend is read-only: without a series, the categories would
// stop measuring the same thing.

export function CategoryView({ chart, rows, format, onSelect, horizontal = false, kindOf }: ChartProps<CategoryChart | ComboChart> & { horizontal?: boolean; kindOf: (s: Series) => Layer['kind'] }) {
  const t = useT()
  const legend = useLegend()
  // Group all the rows only when they or the chart change, not on every repaint.
  const shaped = useMemo(
    () =>
      shapeOrProblem(() => {
        const data = categories(chart, rows, format)
        return { data, marks: chart.series.map((s, j) => chartMarks(chart.highlight, chart, data.keys, data.values[j]!, s.y)) }
      }),
    [chart, rows, format],
  )
  const zoom = useRangeZoom('problem' in shaped ? [] : shaped.data.data.keys)
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const { data, marks } = shaped.data
  const stack = 'stack' in chart ? chart.stack : undefined
  const pct = stack === 'percent' ? percentStack(data) : null
  const window = <T,>(list: T[]) => list.slice(zoom.from, zoom.to)
  const all = data.keys.map((k) => format.key(k, chart.granularity, chart.x))
  const labels = window(all)
  const layers = chart.series.map((s, j): Layer & { id: string; hit: Array<Mark | undefined> } => ({
    id: String(j),
    kind: kindOf(s),
    name: s.name !== undefined ? format.text(s.name) : format.column(s.y),
    color: colorOf(s, j),
    values: window(pct ? pct.values[j]! : data.values[j]!),
    axis: s.axis ?? 'left',
    format: pct ? 'percent' : s.format,
    stack: stack ? 'stack' : undefined,
    marks: window(marks[j]!),
    hit: marks[j]!,
  }))
  const shown = pct ? layers : layers.filter((l) => !legend.isHidden(l.id))
  const signals = pct ? window(pct.signals).map((s, i) => [s, labels[i]] as [PercentSignal, string]).filter(([s]) => s) : []
  return (
    <>
      <CategoryPlot
        label={format.text(chart.title)}
        categories={labels}
        layers={shown}
        format={format}
        horizontal={horizontal}
        onSelect={onSelect ? (i) => onSelect(byKey(chart.x, data.keys[zoom.from + i]!, format, chart.granularity)) : undefined}
        brush={(area) => brushOf(zoom, horizontal ? 'y' : 'x', area)}
      />
      <ZoomBar zoom={zoom} />
      <Legend items={layers.map((l) => ({ id: l.id, name: l.name, color: l.color }))} state={pct ? undefined : legend} />
      <HighlightNotes labels={all} marks={shown.map((l) => l.hit)} format={format} />
      <Notes
        items={[
          data.truncated && t('report.note.truncated', { n: data.keys.length }),
          ...signals.map(([s, label]) => t(`report.signal.${s}`, { what: label })),
        ]}
      />
    </>
  )
}
