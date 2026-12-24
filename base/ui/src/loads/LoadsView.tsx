import { useEffect, useId, useRef, useState } from 'react'
import { EngineError, LOAD_UPLOAD_MAX_BYTES, loadRunEnded, type Load, type LoadPreview, type LoadRun, type LoadSettings, type LoadUpload, type LoadsApi } from '../../../sdk'
import { useBusyWhen } from '../ai-person/AiPerson'
import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { directionOf } from '../i18n/localize'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { useMyGroup } from '../permissions/hooks'
import { licenseRuleKey } from '../license/license'
import { useAtomLabels } from '../permissions/labels'
import { sizeText } from './format'
import { PreviewPanel } from './Preview'
import { RunPanel } from './Run'
import { withColumn } from './settings'
import { SettingsPanel } from './SettingsPanel'
import { useLoadRun, useLoads } from './useLoads'

/** The address of the loads screen: it belongs to the base, like the activity one. */
export const LOADS_ROUTE = 'base:loads'

const asError = (e: unknown) => (e instanceof EngineError ? e : new EngineError(0, 'unreachable', e instanceof Error ? e.message : String(e)))
const aborted = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

/** Who can adjust how the file is read on this machine: the owner and the administrators. */
function useMayAdjust(): boolean {
  const group = useMyGroup()
  return group === 'owner' || group === 'admins'
}

/** The Excel and CSV loads this person can run: test, run, follow and see what did not get in. */
export function LoadsView({ pollMs }: { pollMs?: number } = {}) {
  const t = useT()
  const { language } = useI18n()
  const { loads, error, reload, api } = useLoads({ pollMs })
  const mayAdjust = useMayAdjust()
  return (
    <div className="loads" dir={directionOf(language)} lang={language}>
      <header className="screen-header">
        <div>
          <h1>{t('load.title')}</h1>
          <p className="muted">{t('load.about')}</p>
        </div>
      </header>
      {error ? (
        <EngineErrorNotice error={error}>
          <button type="button" onClick={() => void reload()}>{t('report.retry')}</button>
        </EngineErrorNotice>
      ) : null}
      {!loads && !error ? <p className="muted">{t('list.loading')}</p> : null}
      {loads?.length === 0 ? <p className="muted empty">{t('load.none')}</p> : null}
      {loads?.map((load) => <LoadCard key={load.id} load={load} api={api} reload={reload} mayAdjust={mayAdjust} pollMs={pollMs} open={loads.length === 1} />)}
    </div>
  )
}

function LoadCard({ load, api, reload, mayAdjust, pollMs, open }: { load: Load; api: LoadsApi; reload: () => Promise<void>; mayAdjust: boolean; pollMs?: number; open: boolean }) {
  const t = useT()
  const { language } = useI18n()
  const [shown, setShown] = useState(open)
  // Collapsed, the card keeps what is its own: the file that is sent or was already sent, the test and the run being
  // followed.
  const [opened, setOpened] = useState(open)
  const last = load.last_run
  return (
    <details className="load-card" open={shown} data-load={load.id} onToggle={(e) => {
      setShown(e.currentTarget.open)
      if (e.currentTarget.open) setOpened(true)
    }}>
      <summary>
        <strong>{load.title}</strong> <span className="muted">· <bdi>{load.screen_title}</bdi></span>
        {last ? <span className="load-last muted">{t(`load.state.${last.state}`)} · {new Date(last.ended_at ?? last.started_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</span> : null}
      </summary>
      {opened ? <LoadBody load={load} api={api} reload={reload} mayAdjust={mayAdjust} pollMs={pollMs} /> : null}
    </details>
  )
}

type Uploading = { name: string; sent: number; total: number; stop: AbortController }

function LoadBody({ load, api, reload, mayAdjust, pollMs }: { load: Load; api: LoadsApi; reload: () => Promise<void>; mayAdjust: boolean; pollMs?: number }) {
  const t = useT()
  const index = useAtomIndex()
  const { language } = useI18n()
  const labels = useAtomLabels()
  const { status } = useEngine()
  const pick = useId()
  const alive = useRef(true)
  const [upload, setUpload] = useState<LoadUpload | null>(null)
  const [uploading, setUploading] = useState<Uploading | null>(null)
  const [preview, setPreview] = useState<LoadPreview | null>(null)
  const [busy, setBusy] = useState<'preview' | 'run' | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [note, setNote] = useState('')
  // The file for which it is asked whether everything is really replaced: the yes is valid only for it.
  const [asking, setAsking] = useState<string | null>(null)
  const [draft, setDraft] = useState<LoadSettings | null>(null)
  const [started, setStarted] = useState<LoadRun | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  // The file the last own run started with: it is its own until it ends.
  const [used, setUsed] = useState<{ run: number; upload: string } | null>(null)
  // A file to load, a written note, the open settings or a request on its way would be lost on leaving.
  useBusyWhen(uploading !== null || (upload !== null && upload.upload !== used?.upload) || asking !== null || note.trim() !== '' || showSettings || draft !== null || busy !== null)
  const leaving = useRef<() => void>(() => undefined)
  leaving.current = () => {
    uploading?.stop.abort()
    // On leaving, what was uploaded and no run uses anymore would no longer be found by anyone.
    if (upload && upload.upload !== used?.upload && busy !== 'run') void api.deleteUpload(load.id, upload.upload).catch(() => undefined)
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      leaving.current()
    }
  }, [])

  // The newest run is followed: the own one, or a later one the engine lets be seen.
  const followed = started && (!load.last_run || started.id >= load.last_run.id) ? started : load.last_run
  const { run, error: runError, retry } = useLoadRun(api, load.id, followed, { pollMs, onEnd: () => void reload() })

  // The engine deletes the uploaded file when the run that used it ends: only that one stops being there. A run is
  // followed by another only if it already ended.
  const usedEnded = used !== null && ((run?.id === used.run && loadRunEnded(run)) || (load.last_run !== null && (load.last_run.id > used.run || (load.last_run.id === used.run && loadRunEnded(load.last_run)))))
  useEffect(() => {
    if (!usedEnded || !used) return
    setUpload((u) => (u?.upload === used.upload ? null : u))
    setUsed(null)
  }, [usedEnded, used])

  // The list says where each load stands: it is re-read when the run being followed changes state.
  const state = run && !loadRunEnded(run) ? run.state : null
  useEffect(() => {
    if (state) void reload()
  }, [state, reload])

  const guard = async (what: 'preview' | 'run', act: () => Promise<void>) => {
    setBusy(what)
    setError(null)
    try {
      await act()
    } catch (e) {
      if (alive.current) setError(asError(e))
    } finally {
      if (alive.current) setBusy(null)
    }
  }
  const tryNow = async (settings: LoadSettings | null) => {
    setPreview(null)
    const given = mayAdjust ? settings : null
    const result = await api.preview(load.id, { ...(upload ? { upload: upload.upload } : {}), ...(given ? { settings: given } : {}) })
    if (alive.current) setPreview(result)
  }
  const tryIt = (settings: LoadSettings | null = draft) => guard('preview', () => tryNow(settings))
  // What is proposed is added to what is already in tests or, if there is none, to what is saved on this machine: what
  // is
  // tested and what is saved change the whole settings.
  const trySuggestion = (field: string, patch: Parameters<typeof withColumn>[2]) =>
    guard('preview', async () => {
      const next = withColumn(draft ?? (await api.settings(load.id)).settings, field, patch)
      if (!alive.current) return
      setDraft(next)
      setShowSettings(true)
      await tryNow(next)
    })
  const start = () =>
    guard('run', async () => {
      setAsking(null)
      const run = await api.run(load.id, { ...(upload ? { upload: upload.upload } : {}), ...(note.trim() ? { note: note.trim() } : {}) })
      if (!alive.current) return
      if (upload) setUsed({ run: run.id, upload: upload.upload })
      setStarted(run)
      setNote('')
      await reload()
    })
  const drop = async (gone: LoadUpload) => {
    setAsking(null)
    setUpload(null)
    setPreview(null)
    try {
      await api.deleteUpload(load.id, gone.upload)
    } catch (e) {
      if (alive.current && !(e instanceof EngineError && e.status === 404)) setError(asError(e))
    }
  }
  const send = async (file: File) => {
    setAsking(null)
    setError(null)
    setPreview(null)
    const max = status?.load_max_bytes ?? LOAD_UPLOAD_MAX_BYTES
    if (file.size > max) {
      const message = t('load.upload.too_large', { max: sizeText(max, language) })
      setError(new EngineError(0, 'payload_too_large', message, [{ rule: 'load_upload_too_large', message }]))
      return
    }
    const stop = new AbortController()
    setUploading({ name: file.name, sent: 0, total: file.size, stop })
    try {
      const done = await api.upload(load.id, file, file.name, { signal: stop.signal, onProgress: (sent, total) => alive.current && setUploading((u) => (u?.stop === stop ? { ...u, sent, total } : u)) })
      if (alive.current) {
        // The one a run is using is not touched: the engine deletes it when it ends.
        if (upload && upload.upload !== used?.upload) void drop(upload)
        setPreview(null)
        setUpload(done)
      }
    } catch (e) {
      if (alive.current && !aborted(e)) setError(asError(e))
    } finally {
      if (alive.current) setUploading(null)
    }
  }

  const screen = load.screen_title
  // A screen that withdraws keeps what is replaced, and what is frozen cannot be replaced.
  const keeping = screenOf(index.screens.get(load.screen))?.keeping
  const replaces = [t(keeping?.delete === 'retire' ? 'load.mode.replace.retire' : 'load.mode.replace', { screen }), ...(keeping?.freeze ? [t('load.mode.replace.frozen')] : [])].join(' ')
  const running = run !== null && !loadRunEnded(run)
  const other = load.in_progress && !(running && run?.id === load.in_progress.run) ? load.in_progress : null
  const source = upload ?? load.file
  const sourceKey = upload ? upload.upload : load.file ? JSON.stringify([load.file.name, load.file.bytes, load.file.modified_at]) : null
  // What the license does not allow is not a missing permission: it is said separately, and uploading and testing
  // (which is reading) can continue.
  const mayTry = load.previewable ?? load.runnable
  const licensed = [...new Set(load.missing.map((m) => m.rule))].filter((rule) => licenseRuleKey(rule) !== null)
  const lacking = load.missing.filter((m) => licenseRuleKey(m.rule) === null)
  const ready = mayTry && source !== null && busy === null && uploading === null
  const canRun = load.runnable && ready && !running && other === null
  return (
    <div className="load-body">
      {load.description ? <p>{load.description}</p> : null}
      <p className={load.mode === 'replace' ? 'banner banner-warn' : 'muted'} data-mode={load.mode}>
        {load.mode === 'replace' ? <strong>{replaces}</strong> : t('load.mode.accumulate', { screen, key: load.key.map((k) => labels.fieldTitle(load.screen, k)).join(', ') })}
      </p>
      {load.using_last_valid ? <p className="banner banner-warn">{t('load.using_last_valid')}</p> : null}
      {licensed.map((rule) => (
        <p key={rule} className="banner banner-error" role="note" data-license-block={rule}>
          {t(licenseRuleKey(rule)!)} <code className="rule">{rule}</code>
        </p>
      ))}
      {load.runnable || lacking.length === 0 ? null : (
        <div className="banner banner-error" role="note">
          <strong>{t('load.missing')}</strong>
          <ul>
            {lacking.map((m, i) => (
              <li key={i}>{labels.describe(m.atom)} <code className="atom">{m.atom}</code> <code className="rule">{m.rule}</code></li>
            ))}
          </ul>
        </div>
      )}
      <fieldset className="load-file" disabled={!mayTry || busy === 'run'}>
        <legend>{t('load.file')}</legend>
        {upload ? (
          <p>
            <bdi>{upload.name}</bdi> · {sizeText(upload.bytes, language)} <span className="muted">{t('load.file.uploaded')}</span>{' '}
            <button type="button" disabled={upload.upload === used?.upload || busy !== null} onClick={() => void drop(upload)}>{t('load.file.remove')}</button>
          </p>
        ) : load.file ? (
          <p>
            <bdi>{load.file.name}</bdi> · {sizeText(load.file.bytes, language)}
            {load.file.modified_at ? <> · {new Date(load.file.modified_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</> : null}{' '}
            <span className="muted">{t('load.file.newest')}</span>
          </p>
        ) : (
          <p className="muted">{t('load.file.none', { pattern: load.file_pattern })}</p>
        )}
        {uploading ? (
          <p role="status">
            <bdi>{uploading.name}</bdi> <progress max={uploading.total || 1} value={uploading.sent} aria-label={t('load.uploading')} /> {t('load.uploading.of', { sent: sizeText(uploading.sent, language), total: sizeText(uploading.total, language) })}{' '}
            <button type="button" onClick={() => uploading.stop.abort()}>{t('form.cancel')}</button>
          </p>
        ) : (
          <label className="load-pick" htmlFor={pick}>
            {t('load.file.choose')}
            <input
              className="sr-only"
              id={pick}
              type="file"
              accept=".csv,.txt,.tsv,.xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0]
                // The same file, corrected, can be chosen again.
                e.target.value = ''
                if (file) void send(file)
              }}
            />
          </label>
        )}
      </fieldset>
      <div className="load-buttons">
        <button type="button" disabled={!ready} onClick={() => void tryIt()}>{t(busy === 'preview' ? 'load.previewing' : 'load.preview')}</button>
        <button type="button" className={load.mode === 'replace' ? 'danger' : 'primary'} disabled={!canRun} onClick={() => (load.mode === 'replace' && !load.confirms ? setAsking(sourceKey) : void start())}>
          {t('load.run')}
        </button>
        <input className="control load-note" dir="auto" maxLength={200} value={note} placeholder={t('load.note')} aria-label={t('load.note')} onChange={(e) => setNote(e.target.value)} />
      </div>
      {load.confirms ? <p className="muted">{t('load.confirms')}</p> : null}
      {source && asking !== null && asking === sourceKey ? (
        <div className="banner banner-warn" role="alert">
          <p>{replaces}</p>
          <p>{t('load.file')}: <bdi>{source.name}</bdi></p>
          <div className="load-buttons">
            <button type="button" className="danger" disabled={!canRun} onClick={() => void start()}>{t('load.replace.confirm')}</button>
            <button type="button" onClick={() => setAsking(null)}>{t('form.cancel')}</button>
          </div>
        </div>
      ) : null}
      {other ? <p className="banner banner-warn" role="status">{t('load.in_progress', { screen, state: t(`load.state.${other.state}`) })}</p> : null}
      {error ? <LoadProblem error={error} /> : null}
      {preview ? (
        <PreviewPanel
          preview={preview}
          screen={load.screen}
          onTry={
            mayAdjust
              ? (s, { date }) => void trySuggestion(s.field, date ? { formats: [date] } : { number: s.number ?? undefined })
              : undefined
          }
        />
      ) : null}
      {runError ? (
        <EngineErrorNotice error={runError}>
          <button type="button" onClick={retry}>{t('report.retry')}</button>
        </EngineErrorNotice>
      ) : null}
      {run ? <RunPanel api={api} run={run} /> : null}
      <History api={api} load={load} current={run?.id ?? null} />
      {mayAdjust ? (
        <details className="load-more" open={showSettings} onToggle={(e) => setShowSettings(e.currentTarget.open)}>
          <summary>{t('load.settings.title')}{load.settings ? <span className="muted"> · {t('load.settings.on')}</span> : null}</summary>
          {showSettings ? <SettingsPanel api={api} load={load.id} screen={load.screen} draft={draft} onDraft={setDraft} onTry={(s) => { setDraft(s); void tryIt(s) }} onSaved={() => void reload()} /> : null}
        </details>
      ) : null}
    </div>
  )
}

/** A problem of the load, with what the file does have when the engine says so (its sheets, its headers). */
function LoadProblem({ error }: { error: EngineError }) {
  const t = useT()
  const options = [...new Set(error.details.flatMap((d) => (Array.isArray((d as { options?: unknown }).options) ? ((d as { options: unknown[] }).options.map(String)) : [])))]
  return <EngineErrorNotice error={error}>{options.length > 0 ? <p>{t('load.options', { options: options.join(' · ') })}</p> : null}</EngineErrorNotice>
}

/** The previous runs of a load. */
function History({ api, load, current }: { api: LoadsApi; load: Load; current: number | null }) {
  const t = useT()
  const { language } = useI18n()
  const [open, setOpen] = useState(false)
  const [runs, setRuns] = useState<LoadRun[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [shown, setShown] = useState<LoadRun | null>(null)
  const stamp = `${load.last_run?.id ?? 0}:${load.last_run?.state ?? ''}`
  const read = async (cursor?: string) => {
    try {
      const page = await api.runs(load.id, { cursor })
      setRuns((old) => (cursor ? [...(old ?? []), ...page.runs] : page.runs))
      setNext(page.next_cursor)
      setError(null)
    } catch (e) {
      setError(asError(e))
    }
  }
  useEffect(() => {
    if (open) void read()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stamp])
  if (!load.last_run) return null
  return (
    <details className="load-more" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t('load.history')}</summary>
      {error ? <EngineErrorNotice error={error} /> : null}
      {open && !runs && !error ? <p className="muted">{t('list.loading')}</p> : null}
      <ul className="load-history">
        {runs?.map((r) => (
          <li key={r.id}>
            <button type="button" aria-expanded={shown?.id === r.id} disabled={r.id === current} onClick={() => setShown(shown?.id === r.id ? null : r)}>
              {new Date(r.started_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })} · {t(`load.state.${r.state}`)}
              {r.file ? <> · <bdi>{r.file.name}</bdi></> : null}
            </button>
            {shown?.id === r.id ? <RunPanel api={api} run={r} /> : null}
          </li>
        ))}
      </ul>
      {next ? <button type="button" onClick={() => void read(next)}>{t('load.history.more')}</button> : null}
    </details>
  )
}
