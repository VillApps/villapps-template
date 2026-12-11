import { useEffect, useMemo, useRef, useState } from 'react'
import { EngineError, FunctionRunError, type AvailableFunction, type FunctionButton } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useFunction } from '../engine/useFunction'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { useT } from '../i18n/I18n'

/** How long what the action returned stays in view, in ms. */
export const RESULT_SHOWN_MS = 6000

/** A button of a list: the action it runs and its label. */
export interface ScreenFunction {
  fn: AvailableFunction
  button: FunctionButton
}

/**
 * The actions with code that the page's user can run from this screen's list (the approved and granted ones that have
 * a button here). Empty if there are none, or if the engine does not know them: the button is not drawn.
 */
export function useScreenFunctions(screenId: string): { entries: ScreenFunction[]; error: EngineError | null } {
  const { atoms, grants } = useEngine()
  const api = useFunction()
  const [available, setAvailable] = useState<AvailableFunction[]>([])
  const [error, setError] = useState<EngineError | null>(null)
  // Read again when the atoms or the permissions change: an action that is approved or denied appears or goes away.
  const grantsKey = useMemo(() => [...grants.denied].sort().join('|'), [grants])
  useEffect(() => {
    let cancelled = false
    api
      .available()
      .then((list) => {
        if (cancelled) return
        setAvailable(list)
        setError(null)
      })
      .catch((e) => {
        if (cancelled) return
        setAvailable([])
        // An engine that does not know code actions does not offer them; any other failure is reported.
        setError(e instanceof EngineError && e.status !== 404 ? e : null)
      })
    return () => {
      cancelled = true
    }
  }, [api, atoms, grantsKey])
  const entries = useMemo(
    () => available.flatMap((fn) => fn.buttons.filter((b) => b.screen === screenId).map((button) => ({ fn, button }))),
    [available, screenId],
  )
  return { entries, error }
}

/** Whether the button has a selection that suits it: `one` asks for exactly one record, `many` at least one. */
export const selectionFits = (mode: FunctionButton['selection'], count: number): boolean =>
  mode === 'none' ? true : mode === 'one' ? count === 1 : count >= 1

type RunView =
  | { kind: 'idle' }
  | { kind: 'running'; progress: unknown }
  | { kind: 'done'; result: unknown }
  | { kind: 'failed'; error: unknown }

const show = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

function FunctionButtonView({ entry, ids, screenId, onFinished, pollMs }: { entry: ScreenFunction; ids: number[]; screenId: string; onFinished?: () => void; pollMs?: number }) {
  const t = useT()
  const api = useFunction()
  const [view, setView] = useState<RunView>({ kind: 'idle' })
  const controller = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // What the action returned stays in view for a moment.
  useEffect(() => {
    if (view.kind !== 'done') return
    const timer = setTimeout(() => setView({ kind: 'idle' }), RESULT_SHOWN_MS)
    return () => clearTimeout(timer)
  }, [view])

  const { fn, button } = entry
  const running = view.kind === 'running'
  const fits = selectionFits(button.selection, ids.length)

  const run = async () => {
    const mine = new AbortController()
    controller.current = mine
    setView({ kind: 'running', progress: null })
    try {
      const result = await api.runAndWait(fn.id, {
        selection: button.selection === 'none' ? undefined : { screen: screenId, ids },
        signal: mine.signal,
        pollMs,
        onProgress: (progress) => mounted.current && setView({ kind: 'running', progress }),
      })
      if (mounted.current) setView({ kind: 'done', result })
    } catch (error) {
      if (mounted.current) setView({ kind: 'failed', error })
    } finally {
      onFinished?.()
    }
  }

  const failure = (error: unknown) => {
    if (error instanceof FunctionRunError) {
      return error.state === 'failed'
        ? <strong role="alert">{`${error.errorName}: ${error.message}`}</strong>
        : <strong role="alert">{t(`function.interrupted.${error.reason}`)}</strong>
    }
    if (error instanceof DOMException && error.name === 'AbortError') return <strong role="alert">{t('function.interrupted.cancelled')}</strong>
    if (error instanceof EngineError) {
      return <EngineErrorNotice error={error} />
    }
    return <strong role="alert">{String(error)}</strong>
  }

  return (
    <span className="function-button" data-function={fn.id}>
      <button
        type="button"
        className="primary"
        disabled={running || !fits}
        title={fits ? (fn.description ?? undefined) : t(button.selection === 'one' ? 'function.chooseOne' : 'function.chooseSome')}
        onClick={() => void run()}
      >
        {button.label}
      </button>
      {running ? (
        <span className="function-progress" role="status">
          {view.progress === null ? t('function.running') : t('function.progress', { value: show(view.progress) })}{' '}
          <button type="button" onClick={() => controller.current?.abort()}>
            {t('function.cancel')}
          </button>
        </span>
      ) : null}
      {view.kind === 'done' ? (
        <span className="function-result banner banner-ok" role="status">
          {view.result === null || view.result === undefined ? t('function.done') : t('function.doneWith', { value: show(view.result) })}
        </span>
      ) : null}
      {view.kind === 'failed' ? (
        <span className="function-error">
          {failure(view.error)}
        </span>
      ) : null}
    </span>
  )
}

/** The buttons of the code actions of a screen's list; draws nothing if the user has none. */
export function FunctionButtons({ entries, ids, screenId, error, onFinished, pollMs }: { entries: ScreenFunction[]; ids: number[]; screenId: string; error?: EngineError | null; onFinished?: () => void; pollMs?: number }) {
  const t = useT()
  if (entries.length === 0 && !error) return null
  return (
    <div className="function-buttons" role="group" aria-label={t('function.group')}>
      {error ? <EngineErrorNotice error={error} /> : null}
      {entries.map((entry, i) => (
        <FunctionButtonView key={`${entry.fn.id}#${i}`} entry={entry} ids={ids} screenId={screenId} onFinished={onFinished} pollMs={pollMs} />
      ))}
      {entries.some((e) => e.button.selection !== 'none') ? <span className="muted">{t('function.selected', { n: ids.length })}</span> : null}
    </div>
  )
}
