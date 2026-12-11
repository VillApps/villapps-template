import { useEffect, useState } from 'react'
import { EngineError, loadRunEnded, type LoadCounts, type LoadRejectPage, type LoadRun, type LoadsApi } from '../../../sdk'
import { screenOf, useAtomIndex } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { licenseRuleKey } from '../license/license'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { PanelButton } from '../permissions/PanelButton'
import { RejectsTable, Warnings } from './Preview'

const COUNTS: Array<keyof LoadCounts> = ['read', 'inserted', 'updated', 'removed', 'rejected', 'omitted', 'repeated', 'dropped']

/** The counts of a run; what does not apply to its mode (and is zero) is not shown. */
export function Counts({ run }: { run: LoadRun }) {
  const t = useT()
  const index = useAtomIndex()
  if (!run.counts) return null
  const retires = screenOf(index.screens.get(run.screen))?.keeping?.delete === 'retire'
  const always = new Set<keyof LoadCounts>(['read', 'inserted', 'rejected', run.mode === 'replace' ? 'removed' : 'updated'])
  return (
    <dl className="load-counts">
      {COUNTS.filter((c) => always.has(c) || run.counts![c] > 0).map((c) => (
        <div key={c} data-count={c}>
          <dt>{t(c === 'removed' && retires ? 'load.count.retired' : `load.count.${c}`)}</dt>
          <dd>{run.counts![c]}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The rejected rows of a run, by pages. */
export function Rejects({ api, load, run, pageSize = 100 }: { api: LoadsApi; load: string; run: number; pageSize?: number }) {
  const t = useT()
  const [cursors, setCursors] = useState<string[]>([])
  const [page, setPage] = useState<LoadRejectPage | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const cursor = cursors.at(-1)
  useEffect(() => {
    let cancelled = false
    api
      .rejects(load, run, { limit: pageSize, cursor })
      .then((p) => {
        if (cancelled) return
        setPage(p)
        setError(null)
      })
      .catch((e) => !cancelled && setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e))))
    return () => {
      cancelled = true
    }
  }, [api, load, run, cursor, pageSize])
  if (error) return <EngineErrorNotice error={error} />
  if (!page) return <p className="muted">{t('list.loading')}</p>
  return (
    <>
      {page.kept < page.total ? <p className="muted">{t('load.rejects.kept', { kept: page.kept, total: page.total })}</p> : null}
      <RejectsTable rejects={page.rejects} />
      {cursors.length > 0 || page.next_cursor ? (
        <p className="pager">
          <button type="button" disabled={cursors.length === 0} onClick={() => setCursors((c) => c.slice(0, -1))}>{t('list.previous')}</button>
          <button type="button" disabled={!page.next_cursor} onClick={() => page.next_cursor && setCursors((c) => [...c, page.next_cursor!])}>{t('list.next')}</button>
        </p>
      ) : null}
    </>
  )
}

/**
 * Why the license does not allow confirming the run; sometimes because of the place of whoever started it and not of
 * whoever is looking.
 */
function useConfirmRefusal(run: LoadRun): string | null {
  const t = useT()
  const why = run.confirm_refusal
  if (!why) return null
  if (why.of === 'starter' && why.rule === 'license_no_seat') return t('load.confirm.starter_no_seat')
  const key = licenseRuleKey(why.rule)
  return key ? t(key) : why.message
}

/** How a run is going or how it ended: its state, counts, rejections and, if it is waiting, where it is confirmed. */
export function RunPanel({ api, run }: { api: LoadsApi; run: LoadRun }) {
  const t = useT()
  const { language } = useI18n()
  const [showRejects, setShowRejects] = useState(false)
  const when = (at: string) => new Date(at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
  const { state, progress } = run
  const refusal = useConfirmRefusal(run)
  const rejected = run.counts?.rejected ?? 0
  const tone = state === 'done' ? 'banner-ok' : state === 'failed' ? 'banner-error' : loadRunEnded(run) || state === 'awaiting_confirmation' ? 'banner-warn' : ''
  return (
    <section className="load-run" data-state={state} aria-label={t('load.run.title', { run: run.id })}>
      <div className={`banner ${tone}`} role={state === 'failed' ? 'alert' : 'status'}>
        <strong>{t(`load.state.${state}`)}</strong>
        {run.file ? <> · <bdi>{run.file.name}</bdi></> : null} <span className="muted">{when(run.ended_at ?? run.started_at)}</span>
        {state === 'failed' ? <p>{run.message ?? ''} {run.reason ? <code className="rule">{run.reason}</code> : null}</p> : null}
        {['failed', 'cancelled', 'expired', 'interrupted'].includes(state) ? <p>{t('load.nothing_changed')}</p> : null}
        {state === 'awaiting_confirmation' ? (
          <>
            {refusal ? <p data-license-block={run.confirm_refusal!.rule}>{refusal} <code className="rule">{run.confirm_refusal!.rule}</code></p> : <p>{t('load.confirm.where')}</p>}
            {run.expires_at ? <p className="muted">{t('load.confirm.expires', { when: when(run.expires_at) })}</p> : null}
            <PanelButton panel="loads">{t('load.confirm.open')}</PanelButton>
          </>
        ) : null}
        {progress ? (
          <p>
            <progress max={progress.total ?? undefined} value={progress.total === null ? undefined : progress.rows} aria-label={t(`load.state.${state}`)} />{' '}
            {progress.total === null ? t('load.progress', { rows: progress.rows }) : t('load.progress.of', { rows: progress.rows, total: progress.total })}
          </p>
        ) : null}
      </div>
      {run.counts && state !== 'done' ? <p className="muted">{t('load.counts.would')}</p> : null}
      <Counts run={run} />
      <Warnings warnings={run.warnings} />
      {run.reject_groups.length > 0 ? (
        <ul className="load-reject-groups">
          {run.reject_groups.map((g, i) => (
            <li key={i}>
              <strong>{g.count}</strong> · {g.column ? <bdi>{g.column}</bdi> : t('load.reject.whole_row')}: {g.message} <code className="rule">{g.rule}</code>
            </li>
          ))}
        </ul>
      ) : null}
      {rejected > 0 ? (
        <>
          <button type="button" aria-expanded={showRejects} onClick={() => setShowRejects((s) => !s)}>{t(showRejects ? 'load.rejects.hide' : 'load.rejects.show', { n: rejected })}</button>
          {showRejects ? <Rejects key={run.id} api={api} load={run.load} run={run.id} /> : null}
        </>
      ) : null}
    </section>
  )
}
