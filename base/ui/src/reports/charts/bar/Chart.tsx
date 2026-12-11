import { CategoryView } from '../../CategoryView'
import type { CategoryChart, ChartProps } from '../../types'

/** Bars: one per value of `x` and series; `stack: true` stacks them and `'percent'` stacks them to 100 %. */
export default function BarChart(props: ChartProps<CategoryChart>) {
  return <CategoryView {...props} kindOf={() => 'bar'} />
}
