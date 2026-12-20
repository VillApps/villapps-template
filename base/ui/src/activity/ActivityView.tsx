import { Fragment, useMemo, useState } from 'react'
import type { AuditEntry } from '../../../sdk'
import { screenOf, useAtomIndex } from '../engine/EngineContext'
import { useAudit } from '../engine/useAudit'
import { useI18n, useT, type Translate } from '../i18n/I18n'
import { actorDetail, actorLabel } from './actorLabel'
import { AiCalls } from './AiCalls'
import { stepRun } from './aiStep'
import { useUndoOffered } from './useAiCalls'

/** The address of the activity view: it carries a colon, which no screen id can have. */
export const ACTIVITY_ROUTE = 'base:activity'

/** The "who" filter: empty, a group (`owner`, `ai`, `admins` or a created one) or a person (`person:<account>`). */
type Who = string

const ACTIONS = ['create', 'update', 'delete', 'retire', 'import', 'ai_step', 'load', 'entry_link_created', 'entry_link_revoked', 'entry_rejected', 'live_requested', 'live_done', 'live_declined', 'live_expired']
const FIXED_GROUPS = ['owner', 'ai', 'admins']
/**
 * Each contract route with its text: a record over the type, so that a new contract route does not compile without
 * its own (otherwise the column would show the raw identifier).
 */
const VIAS: Record<AuditEntry['actor']['via'], `activity.via.${AuditEntry['actor']['via']}`> = {
  control_channel: 'activity.via.control_channel',
  app_page: 'activity.via.app_page',
  engine_screen: 'activity.via.engine_screen',
  companion: 'activity.via.companion',
  companion_page: 'activity.via.companion_page',
  entry: 'activity.via.entry',
  ai_window: 'activity.via.ai_window',
  person_ai: 'activity.via.person_ai',
}

function who(entry: AuditEntry, t: Translate): string {
  return actorLabel(entry.actor, t)
}

/**
 * The app's activity: every write the engine left in its log, most recent first. Every app gets it from the base
 * without declaring anything. It shows what the engine returns (the engine already removed what was denied) and keeps
 * itself up to date when the change stream announces a write.
 */
export function ActivityView() {
  const t = useT()
  const { text, language } = useI18n()
  const index = useAtomIndex()
  const [group, setGroup] = useState<Who>('')
  const [screen, setScreen] = useState('')
  const [byCall, setByCall] = useState(false)
  const undoOffered = useUndoOffered()
  const calls = undoOffered && byCall
  const person = group.startsWith('person:') ? group.slice('person:'.length) : undefined
  const { entries, loading, loadingMore, error, hasMore, loadMore, refetch } = useAudit({
    group: group && !person ? group : undefined,
    person,
    screen: screen || undefined,
  })
  // The people and groups that already appeared in what was read (the filter keeps the chosen one even if it no longer
  // shows up).
  const seen = useMemo(() => {
    const groups = new Set<string>()
    const people = new Map<string, string>()
    for (const entry of entries) {
      if (!FIXED_GROUPS.includes(entry.actor.group)) groups.add(entry.actor.group)
      if (entry.actor.person) people.set(entry.actor.person.account, entry.actor.person.name)
    }
    return { groups: [...groups], people: [...people.entries()] }
  }, [entries])
  const groupOptions = [...new Set([...seen.groups, ...(group && !person && !FIXED_GROUPS.includes(group) ? [group] : [])])]
  const personOptions = new Map(seen.people)
  if (person && !personOptions.has(person)) personOptions.set(person, person)

  const screens = useMemo(() => {
    const seen = new Map<string, string>()
    for (const entry of index.screens.values()) {
      if (entry.state === 'unavailable' || !entry.granted || seen.has(entry.id)) continue
      seen.set(entry.id, text(screenOf(entry)?.title) || entry.id)
    }
    return [...seen.entries()]
  }, [index, text])

  const when = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'medium' }), [language])
  const screenTitle = (id: string | null): string => {
    if (id === null) return '—'
    const entry = index.screens.get(id)
    return (entry && text(screenOf(entry)?.title)) || id
  }
  const stepTitle = (id: string): string => {
    const entry = index.aiSteps.get(id)
    return (entry && text((entry.definition as { title?: Parameters<typeof text>[0] } | null)?.title)) || id
  }
  const label = (map: string[], prefix: string, value: string) => (map.includes(value) ? t(`${prefix}.${value}`) : value)
  const filtered = group !== '' || screen !== ''

  return (
    <section aria-labelledby="activity-title" className="activity">
      <header className="screen-header">
        <h1 id="activity-title">{t('activity.title')}</h1>
      </header>
      {undoOffered ? (
        <div className="activity-views" role="group" aria-label={t('undo.views')}>
          <button type="button" aria-pressed={!calls} onClick={() => setByCall(false)}>
            {t('undo.view.all')}
          </button>
          <button type="button" aria-pressed={calls} onClick={() => setByCall(true)}>
            {t('undo.view.calls')}
          </button>
        </div>
      ) : null}
      <div className="activity-filters">
        {calls ? null : <label>
          {t('activity.filter.who')}
          <select className="control" value={group} onChange={(e) => setGroup(e.target.value as Who)}>
            <option value="">{t('activity.filter.all')}</option>
            <option value="owner">{t('activity.who.owner')}</option>
            <option value="ai">{t('activity.who.ai')}</option>
            <option value="admins">{t('activity.who.admins')}</option>
            {groupOptions.map((id) => (
              <option key={`g:${id}`} value={id}>
                {id === 'entry' ? t('activity.via.entry') : t('activity.group', { group: id })}
              </option>
            ))}
            {[...personOptions.entries()].map(([account, name]) => (
              <option key={`p:${account}`} value={`person:${account}`}>
                {name}
              </option>
            ))}
          </select>
        </label>}
        <label>
          {t('activity.filter.screen')}
          <select className="control" value={screen} onChange={(e) => setScreen(e.target.value)}>
            <option value="">{t('activity.filter.all')}</option>
            {screens.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {calls ? <AiCalls screen={screen || undefined} /> : null}
      {calls ? null : <>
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
      ) : entries.length === 0 ? (
        error ? null : <p className="muted empty">{filtered ? t('activity.empty_filtered') : t('activity.empty')}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('activity.column.when')}</th>
                <th scope="col">{t('activity.column.who')}</th>
                <th scope="col">{t('activity.column.via')}</th>
                <th scope="col">{t('activity.column.action')}</th>
                <th scope="col">{t('activity.column.screen')}</th>
                <th scope="col">{t('activity.column.record')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const run = stepRun(entry, t)
                return (
                <Fragment key={entry.id}>
                <tr data-group={entry.actor.group} data-action={entry.action}>
                  <td>
                    <time dateTime={entry.at} title={entry.at}>
                      {when.format(new Date(entry.at))}
                    </time>
                  </td>
                  <td>
                    <span>{who(entry, t)}</span>
                    {actorDetail(entry.actor, t) ? <small className="muted activity-detail">{actorDetail(entry.actor, t)}</small> : null}
                    {entry.actor.proposed_by ? <small className="muted activity-detail">{t('undo.proposed_by', { name: entry.actor.proposed_by.name })}</small> : null}
                    {entry.actor.proposed_by?.task ? <small className="muted activity-detail">{t('activity.prepared_by_task')}</small> : null}
                    {entry.actor.approval?.by === 'delegation' ? <small className="muted activity-detail">{t('activity.approved_by_delegation')}</small> : null}
                    {entry.actor.approval?.by === 'task' ? <small className="muted activity-detail">{t('activity.approved_by_task')}</small> : null}
                  </td>
                  <td>{entry.actor.via in VIAS ? t(VIAS[entry.actor.via]) : entry.actor.via}</td>
                  <td>
                    {label(ACTIONS, 'activity.action', entry.action)}
                    {entry.undoes ? <small className="muted activity-detail">{t('undo.mark.undoes')}</small> : null}
                  </td>
                  <td>{run ? stepTitle(run.step) : screenTitle(entry.screen)}</td>
                  <td className="cell-number">{entry.record === null ? '—' : `#${entry.record}`}</td>
                </tr>
                {run ? (
                  <tr className="activity-step" data-status={run.status}>
                    <td colSpan={6}>
                      <strong className={run.status === 'answered' ? undefined : 'activity-step-problem'}>{run.outcome}</strong>
                      {run.details.length > 0 ? <span className="muted"> · {run.details.join(' · ')}</span> : null}
                      {run.input !== null || run.output !== null || run.rejected !== null ? (
                        <details>
                          <summary>{t(run.reached ? 'activity.step.show' : 'activity.step.show_unsent')}</summary>
                          {run.input !== null ? (
                            <>
                              <h4>{t(run.reached ? 'activity.step.input' : 'activity.step.input_unsent')}</h4>
                              <pre>{run.input}</pre>
                            </>
                          ) : null}
                          {run.rejected !== null ? (
                            <>
                              <h4>{t('activity.step.output_rejected')}</h4>
                              <pre>{run.rejected}</pre>
                            </>
                          ) : null}
                          {run.output !== null ? (
                            <>
                              <h4>{t('activity.step.output')}</h4>
                              <pre>{run.output}</pre>
                            </>
                          ) : null}
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ) : null}
                </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {hasMore ? (
        <div className="list-footer">
          <button type="button" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? t('list.loading') : t('activity.more')}
          </button>
        </div>
      ) : null}
      </>}
    </section>
  )
}
