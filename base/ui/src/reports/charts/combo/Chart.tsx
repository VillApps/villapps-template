import { CategoryView } from '../../CategoryView'
import type { ChartProps, ComboChart } from '../../types'

/** Combo: each series as a bar or line (`shape`) on the left or right axis (`axis`). */
export default function ComboChartView(props: ChartProps<ComboChart>) {
  return <CategoryView {...props} kindOf={(s) => (s.shape === 'line' ? 'line' : 'bar')} />
}
