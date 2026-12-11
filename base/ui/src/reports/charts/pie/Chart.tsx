import { SliceView } from '../../SliceView'
import type { ChartProps, SliceChart } from '../../types'

/** Pie: what part of the total each value of `x` contributes. */
export default function PieChart(props: ChartProps<SliceChart>) {
  return <SliceView {...props} hole={0} />
}
