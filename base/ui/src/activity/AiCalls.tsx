import { useMemo, useState } from 'react'
import { EngineError, type AiCall, type AiCallEntry, type ReadValue } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { useAtomLabels } from '../permissions/labels'
import { PanelButton } from '../permissions/PanelButton'
import { plainText } from '../relations'
import { useAiCalls, usePendingUndo } from './useAiCalls'

/**
 * What the AI did, call by call (a whole transaction), with "Undo". The button only asks the engine for its screen:
 * the plan is shown there and the person decides; the page has nothing to confirm with.
 */
export function AiCalls({ screen }: { screen: string | undefined }) {
  const t = useT()
  const { calls, loading, error, hasMore, loadMore, refetch } = useAiCalls(screen)
  const pending = usePendingUndo()
  return (
    <>
      {error ? (
        <div className="banner banner-error" role="alert">
          <strong>{t('activity.error')}</strong> {error.message}{' '}
          <button type="button" onClick={refetch}>
            {t('piece.retry')}
          </button>
        </div>
      ) : null}
      {loading ? (
        <p className="muted">{t('list.loading')}</p>
      ) : calls.length === 0 ? (
        error ? null : <p className="muted empty">{t(screen ? 'activity.empty_filtered' : 'undo.empty')}</p>
      ) : (
        <ol className="ai-calls">
          {calls.map((call) => (
            <Call key={call.call} call={call} requested={pending.has(call.call)} />
          ))}
        </ol>
      )}
      {hasMore ? (
        <div className="list-footer">
          <button type="button" onClick={loadMore}>
            {t('activity.more')}
          </button>
        </div>
      ) : null}
    </>
  )
}

function Call({ call, requested }: { call: AiCall; requested: boolean }) {
  const { client, appId } = useEngine()
  const { language } = useI18n()
  const t = useT()
  const when = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'medium' }), [language])
  const [whole, setWhole] = useState<AiCallEntry[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const entries = whole ?? call.entries
  const showAll = async () => {
    setFailure(null)
    try {
      setWhole((await client.getAiCall(appId, call.call)).entries)
    } catch (error) {
      setFailure(error instanceof EngineError ? error.message : String(error))
    }
  }
  const who = call.client ? t(call.client.registered ? 'activity.who.ai_named' : 'activity.who.ai_declared', { name: call.client.name }) : t('activity.who.ai')
  return (
    <li className="ai-call" data-call={call.call} data-undone={call.undone_by !== null}>
      <header>
        <time dateTime={call.at} title={call.at}>
          {when.format(new Date(call.at))}
        </time>{' '}
        <strong>{who}</strong> <span>{t(call.records === 1 ? 'undo.records.one' : 'undo.records.other', { n: call.records })}</span>{' '}
        {call.function ? (
          <small className="muted">
            {t('undo.by_function')} <code>{call.function}</code>
          </small>
        ) : null}
        {call.proposed ? <small className="muted mark">{t('undo.mark.proposed')}</small> : null}
        {call.undoes !== null ? <small className="muted mark">{t('undo.mark.undoes')}</small> : null}
        {call.undone_by !== null ? <small className="muted mark">{t('undo.mark.undone')}</small> : null}
        {requested ? <small className="mark">{t('undo.mark.requested')}</small> : null}
        {call.undone_by === null ? (
          <PanelButton panel="undo" args={{ focus: call.call }}>
            {t('undo.button')}
          </PanelButton>
        ) : null}
      </header>
      <ul>
        {entries.map((entry) => (
          <Entry key={entry.id} entry={entry} />
        ))}
      </ul>
      {whole === null && call.entries_more > 0 ? (
        <button type="button" onClick={showAll}>
          {t('undo.show_all', { n: call.entries_more })}
        </button>
      ) : null}
      {failure ? (
        <span className="panel-failure" role="alert">
          {failure}
        </span>
      ) : null}
    </li>
  )
}

/** A write: in which record, what was done and, when changed, from which value to which. */
function Entry({ entry }: { entry: AiCallEntry }) {
  const t = useT()
  const labels = useAtomLabels()
  const before = entry.before ?? {}
  const after = entry.after ?? {}
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((name) => JSON.stringify(before[name]) !== JSON.stringify(after[name]))
  const say = (value: ReadValue | undefined): string => (typeof value === 'boolean' ? t(value ? 'field.boolean.yes' : 'field.boolean.no') : plainText(value) || t('undo.empty_value'))
  return (
    <li data-entry={entry.id} data-action={entry.action}>
      {t(`activity.action.${entry.action}`)} · {labels.screenTitle(entry.screen)} <span className="cell-number">#{entry.record}</span>
      {names.length > 0 ? (
        <ul className="ai-changes">
          {names.map((name) => (
            <li key={name} data-field={name}>
              <span className="muted">{labels.fieldTitle(entry.screen, name)}:</span>{' '}
              {entry.before ? <bdi>{say(before[name])}</bdi> : null}
              {entry.before && entry.after ? (
                <>
                  {' '}
                  <span className="arrow" aria-hidden="true">
                    →
                  </span>{' '}
                </>
              ) : null}
              {entry.after ? <bdi>{say(after[name])}</bdi> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}
