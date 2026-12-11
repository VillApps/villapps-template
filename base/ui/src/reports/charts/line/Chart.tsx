import { CategoryView } from '../../CategoryView'
import type { CategoryChart, ChartProps } from '../../types'

/** Lines: one per series along `x` (with `granularity`, by hour, day or month). */
export default function LineChart(props: ChartProps<CategoryChart>) {
  return <CategoryView {...props} kindOf={() => 'line'} />
}
