import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react'
import { ErrorBoundary } from '../ErrorBoundary'
import { useT } from '../i18n/I18n'
import { Undrawn } from './frame'
import { chartIndex, rejectedChartFolders } from './registry'
import type { ChartProps } from './types'

// Renders a chart with the `Chart.tsx` of its type, found by being in its folder (`registry.ts`). Each type is loaded
// separately and runs inside its own error boundary: a broken (or misdeclared) chart says so in its card and the others keep going.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyChart = ComponentType<ChartProps<any>>

const index = chartIndex()
const rejected = rejectedChartFolders()
const cache = new Map<string, AnyChart>()

function componentOf(type: string): AnyChart | null {
  const loader = index.get(type)
  if (!loader) return null
  let component = cache.get(type)
  if (!component) {
    component = lazy(loader as () => Promise<{ default: AnyChart }>)
    cache.set(type, component)
  }
  return component
}

export function ChartHost(props: ChartProps) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  const type = props.chart.type
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Chart = useMemo(() => componentOf(type), [type, attempt])
  if (!Chart) {
    return (
      <div className="banner banner-warn" role="alert">
        <Undrawn />
        <p>{t('report.chart.unknown', { type, path: type.startsWith('app.') ? `app/charts/${type.slice(4)}/Chart.tsx` : 'app/charts/<name>/Chart.tsx' })}</p>
        {rejected.map((folder) => (
          <p key={folder} data-rejected={folder}>{t('report.chart.bad_name', { folder: `app/charts/${folder}/` })}</p>
        ))}
      </div>
    )
  }
  return (
    <ErrorBoundary
      name={`chart ${type}`}
      resetKey={props.rows}
      whileFailed={<Undrawn />}
      onRetry={() => {
        cache.delete(type)
        setAttempt((n) => n + 1)
      }}
    >
      <Suspense fallback={<p className="muted">{t('list.loading')}</p>}>
        <Chart {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
