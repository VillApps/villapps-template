import { CategoryView } from '../../CategoryView'
import type { CategoryChart, ChartProps } from '../../types'

/** Areas: like `line`, filled; `stack` stacks them (or to 100 % with `'percent'`). */
export default function AreaChart(props: ChartProps<CategoryChart>) {
  return <CategoryView {...props} kindOf={() => 'area'} />
}
