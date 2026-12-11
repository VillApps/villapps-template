import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react'
import type { EngineRecord, ScreenDefinition } from '../../../sdk'
import { Committed } from '../Committed'
import { ErrorBoundary } from '../ErrorBoundary'
import { useT } from '../i18n/I18n'
import { nameOf } from '../views/find'
import { panelPathOf } from './find'
import { panelLoaders } from './sources'

/** What the `Panel.tsx` of a capture screen (`panel: true`) receives, at the foot of its list. */
export interface PanelProps {
  screenId: string
  screen: ScreenDefinition
  /** The records marked in the list, live. */
  selection: {
    ids: number[]
    /** The marked ones that are on the page in view, with their values. */
    records: EngineRecord[]
  }
  /** Reads the list again (after something the engine does not signal on its own). */
  refresh: () => void
}

const cache = new Map<string, ComponentType<PanelProps>>()

function panelFor(screenId: string): ComponentType<PanelProps> | null {
  const path = panelPathOf(screenId)
  if (!path) return null
  let component = cache.get(path)
  if (!component) {
    component = lazy(panelLoaders[path]!)
    cache.set(path, component)
  }
  return component
}

interface HostProps extends PanelProps {
  resetKey?: unknown
  /** The panel was already drawn. */
  onReady?: () => void
  /** The panel failed: its error is already shown in its place. */
  onError?: (error: Error) => void
}

/** A screen's own panel, inside its own boundary: if it fails, the list carries on. */
export function PanelHost({ resetKey, onReady, onError, ...props }: HostProps) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Panel = useMemo(() => panelFor(props.screenId), [props.screenId, attempt])
  if (!Panel) {
    return (
      <p className="banner banner-warn" role="alert">
        {t('panel.missing', { screen: props.screenId, path: `app/screens/${nameOf(props.screenId)}/Panel.tsx` })}
      </p>
    )
  }
  return (
    <ErrorBoundary
      name={`panel ${props.screenId}`}
      resetKey={resetKey ?? Panel}
      onError={onError}
      onRetry={() => {
        // Releases the loaded panel: if it failed on import, the next attempt imports it again.
        const path = panelPathOf(props.screenId)
        if (path) cache.delete(path)
        setAttempt((n) => n + 1)
      }}
    >
      <Suspense fallback={<p className="muted">{t('list.loading')}</p>}>
        <Panel {...props} />
        {onReady ? <Committed onCommit={onReady} /> : null}
      </Suspense>
    </ErrorBoundary>
  )
}
