import { SliceView } from '../../SliceView'
import type { ChartProps, SliceChart } from '../../types'

/** Donut: a pie with a hollow center. */
export default function DonutChart(props: ChartProps<SliceChart>) {
  return <SliceView {...props} hole={0.55} />
}
