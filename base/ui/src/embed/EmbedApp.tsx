import { useCallback, useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react'
import type { AtomEntry, EngineClient, ScreenDefinition } from '../../../sdk'
import { ErrorBoundary } from '../ErrorBoundary'
import { EngineProvider, screenOf, useAtomIndex, useChangeCounters, useEngine } from '../engine/EngineContext'
import type { Catalog, MessageProblem } from '../i18n/catalog'
import { I18nProvider, useT } from '../i18n/I18n'
import { panelPathOf } from '../panels/find'
import { PanelHost } from '../panels/PanelHost'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { hasView } from '../views/find'
import { ViewHost } from '../views/ViewHost'
import type { EmbedHost, EmbedState } from './host'
import { useChosenRecords } from './useChosenRecords'

type Tell = (state: EmbedState) => void

interface Props {
  client: EngineClient
  host: Pick<EmbedHost, 'app' | 'kind' | 'screen'>
  ids: number[]
  /** How many distinct records were chosen: `ids` carries only the ones the panel takes. */
  total: number
  language: string
  catalog: Catalog
  problems: MessageProblem[]
  /** This holds how to re-read everything, while it is mounted. */
  resync: RefObject<(() => void) | null>
  tell: Tell
}

/** A single custom screen, report or panel of the app, without the shell: no menu, no notices, no change flow. */
export function EmbedApp({ client, host, ids, total, language, catalog, problems, resync, tell }: Props) {
  return (
    <I18nProvider language={language} appLanguage={host.app.language} catalog={catalog} problems={problems}>
      <div className="villapps-embed">
        <ErrorBoundary name="embed" onError={(error) => tell({ state: 'failed', message: error.message })}>
          <EngineProvider client={client} appId={host.app.id} changes="manual">
            <Resync to={resync} />
            <Opened kind={host.kind} screen={host.screen} ids={ids} total={total} tell={tell} />
          </EngineProvider>
        </ErrorBoundary>
      </div>
    </I18nProvider>
  )
}

function Resync({ to }: { to: Props['resync'] }) {
  const { resync } = useEngine()
  useEffect(() => {
    to.current = resync
    return () => {
      to.current = null
    }
  }, [to, resync])
  return null
}

/** What shows in place of the screen and what is told to whoever hosts it. */
function Instead({ state, message = '', tell, children }: { state: 'failed' | 'missing'; message?: string; tell: Tell; children: ReactNode }) {
  useEffect(() => tell(state === 'missing' ? { state } : { state, message }), [state, message, tell])
  return <>{children}</>
}

function Warn({ text }: { text: string }) {
  return (
    <p className="banner banner-warn" role="alert">
      {text}
    </p>
  )
}

function Opened({ kind, screen: id, ids, total, tell }: { kind: 'screen' | 'panel'; screen: string; ids: number[]; total: number; tell: Tell }) {
  const { loading, loadError, atoms, resync } = useEngine()
  const index = useAtomIndex()
  const t = useT()
  if (loading) return <p className="muted">{t('list.loading')}</p>
  // With an earlier read the latest is still shown; with none, it says why.
  if (loadError && atoms.length === 0) {
    return (
      <Instead state="failed" message={loadError.message} tell={tell}>
        <EngineErrorNotice error={loadError}>
          <button type="button" onClick={resync}>{t('piece.retry')}</button>
        </EngineErrorNotice>
      </Instead>
    )
  }
  const entry = index.screens.get(id)
  if (entry?.state === 'unavailable') {
    const text = t('screen.unavailable', { id: entry.id })
    return <Instead state="failed" message={text} tell={tell}><Warn text={text} /></Instead>
  }
  if (entry && !entry.granted) return <Instead state="missing" tell={tell}><Warn text={t('screen.not_granted', { id })} /></Instead>
  const screen = screenOf(entry)
  if (!entry || !screen) return <Instead state="missing" tell={tell}><Warn text={t('screen.unknown', { id })} /></Instead>
  const props = { entry, screen, tell }
  return kind === 'panel' ? <OwnPanel key={entry.id} {...props} ids={ids} total={total} /> : <OwnView key={entry.id} {...props} />
}

interface PieceProps {
  entry: AtomEntry
  screen: ScreenDefinition
  tell: Tell
}

function useTold(tell: Tell) {
  const onReady = useCallback(() => tell({ state: 'ready' }), [tell])
  const onError = useCallback((error: Error) => tell({ state: 'failed', message: error.message }), [tell])
  return { onReady, onError }
}

function OwnView({ entry, screen, tell }: PieceProps) {
  const told = useTold(tell)
  const view = <ViewHost screenId={entry.id} screen={screen} resetKey={`${entry.id}:${entry.fingerprint}`} {...told} />
  return hasView(entry.id) ? view : <Instead state="missing" tell={tell}>{view}</Instead>
}

function OwnPanel({ entry, screen, tell, ids, total }: PieceProps & { ids: number[]; total: number }) {
  const told = useTold(tell)
  const { resyncVersion } = useChangeCounters()
  const t = useT()
  const [again, setAgain] = useState(0)
  const refresh = useCallback(() => setAgain((n) => n + 1), [])
  const { selection, error } = useChosenRecords(entry.id, ids, `${resyncVersion}:${again}`)
  const panel = useMemo(() => panelPathOf(entry.id) !== null, [entry.id])
  if (!panel || selection) {
    const shown = <PanelHost screenId={entry.id} screen={screen} selection={selection ?? { ids: [], records: [] }} refresh={refresh} resetKey={`${entry.id}:${entry.fingerprint}`} {...told} />
    // If more were chosen than the panel takes, it says so: a sum or a count would come out short without warning.
    const cut = total > ids.length ? <Warn text={t('embed.ids_cut', { taken: ids.length, total })} /> : null
    return panel ? <>{cut}{shown}</> : <Instead state="missing" tell={tell}>{shown}</Instead>
  }
  if (!error) return <p className="muted">{t('list.loading')}</p>
  return (
    <Instead state="failed" message={error.message} tell={tell}>
      <EngineErrorNotice error={error}>
        <button type="button" onClick={refresh}>{t('piece.retry')}</button>
      </EngineErrorNotice>
    </Instead>
  )
}
