import { CategoryView } from '../../CategoryView'
import type { CategoryChart, ChartProps } from '../../types'

/** Horizontal bars: like `bar`, with the categories from top to bottom (long labels). */
export default function HorizontalBarChart(props: ChartProps<CategoryChart>) {
  return <CategoryView {...props} horizontal kindOf={() => 'bar'} />
}
