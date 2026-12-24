import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import type { ScreenDefinition } from '../../../sdk'
import { ScreenContext } from '../exports/ScreenContext'
import { Committed } from '../Committed'
import { ErrorBoundary } from '../ErrorBoundary'
import { useConnection } from '../engine/EngineContext'
import { useT } from '../i18n/I18n'
import { isAppScreen, nameOf, pathOf } from './find'
import { viewLoaders } from './sources'
import { reportPathOf } from '../reports/registry'
import { reportLoaders } from '../reports/sources'
import { Report } from '../reports/Report'
import type { ReportDefinition } from '../reports/types'
import { isMissingPiece, reloadIfStale } from './stale'

/** What the `View.tsx` of an own screen (`view: custom`) receives. */
export interface ViewProps {
  screenId: string
  screen: ScreenDefinition
}

const cache = new Map<string, ComponentType<ViewProps>>()

function viewFor(screenId: string): ComponentType<ViewProps> | null {
  const path = pathOf(screenId)
  if (path) {
    let component = cache.get(path)
    if (!component) {
      component = lazy(viewLoaders[path]!)
      cache.set(path, component)
    }
    return component
  }
  // Without a `View.tsx`, a `report.ts` next to it: the base draws the report it declares.
  const report = isAppScreen(screenId) ? reportPathOf(nameOf(screenId)) : null
  if (!report) return null
  let component = cache.get(report)
  if (!component) {
    component = lazy(async () => {
      const module = (await reportLoaders[report]!()) as { default: ReportDefinition }
      return { default: ({ screen }: ViewProps) => <Report report={module.default} title={screen.title} description={screen.description} /> }
    })
    cache.set(report, component)
  }
  return component
}

/** Releases the loaded view: if it failed on import, the next attempt imports it again. */
function forget(screenId: string) {
  for (const path of [...cache.keys()]) if (path.endsWith(`/screens/${nameOf(screenId)}/View.tsx`) || path.endsWith(`/screens/${nameOf(screenId)}/report.ts`)) cache.delete(path)
}

interface HostProps {
  screenId: string
  screen: ScreenDefinition
  resetKey?: unknown
  /** The view was already drawn. */
  onReady?: () => void
  /** The view failed: its error is already shown in its place. */
  onError?: (error: Error) => void
}

export function ViewHost({ screenId, screen, resetKey, onReady, onError }: HostProps) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const View = useMemo(() => viewFor(screenId), [screenId, attempt])
  const again = useCallback(() => {
    forget(screenId)
    setAttempt((n) => n + 1)
  }, [screenId])
  // A piece that could not be fetched is asked for again when the engine is back.
  const missing = useRef<typeof View>(null)
  // Leaving the failed piece calls off its reload.
  const check = useRef<AbortController>(null)
  useLayoutEffect(() => () => check.current?.abort(), [View])
  const connection = useConnection()
  useEffect(() => {
    if (connection === 'live' && missing.current && missing.current === View) again()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection])
  if (!View) {
    return (
      <p className="banner banner-warn" role="alert">
        {t('view.missing', { screen: screenId, path: `app/screens/${nameOf(screenId)}/View.tsx` })}
      </p>
    )
  }
  return (
    <ErrorBoundary key={attempt} name={`screen ${screenId}`} resetKey={resetKey ?? View} onError={(error) => {
        if (isMissingPiece(error)) missing.current = View
        check.current?.abort()
        check.current = new AbortController()
        void reloadIfStale(error, undefined, undefined, check.current)
        onError?.(error)
      }} onRetry={again}>
      <Suspense fallback={<p className="muted">{t('list.loading')}</p>}>
        <ScreenContext.Provider value={screenId}>
          <View screenId={screenId} screen={screen} />
        </ScreenContext.Provider>
        {onReady ? <Committed onCommit={onReady} /> : null}
      </Suspense>
    </ErrorBoundary>
  )
}
