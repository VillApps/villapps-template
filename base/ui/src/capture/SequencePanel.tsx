import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { EngineError, isFileFieldType, SEE_LIMITS, type AtomEntry, type EngineRecord, type FieldRule, type ReadValue, type ScreenDefinition, type WriteValue } from '../../../sdk'
import { useAiPerson } from '../ai-person/AiPerson'
import { Cutter } from '../ai-person/see'
import { useBaseOf, useEngine } from '../engine/EngineContext'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { useI18n, useT } from '../i18n/I18n'
import { FormFiles, FormFilesContext } from '../fields/formFiles'
import { FieldEditor } from '../registry'
import { plainText } from '../relations'
import { may } from './allowed'
import { useBaseName, useScreenWithExpiry } from './columns'
import { Creation } from './creation'
import { RecordForm } from './RecordForm'
import { DOUBLE_END_MS, ScanInput } from './ScanInput'
import { alreadyRead, alreadyUpdated, CODE_TYPES, currentStep, keepOf, paused, recordFound, roundSaved, stepDone, type Run } from './sequences'
import { buildWriteValues, initialValues, isEmpty, readToForm, sameValue, toWriteValue, type FormValues } from './values'

/** At how many records with the same code offering a choice stops. */
export const MATCH_LIMIT = 20
/** How long «Saved» stays in view, in ms. */
export const SAVED_SHOWN_MS = 2500

type Found =
  | { kind: 'none'; value: string }
  | { kind: 'many' }
  | { kind: 'series' }
  | { kind: 'several'; records: EngineRecord[] }
  | { kind: 'error'; error: EngineError }

interface Props {
  entry: AtomEntry
  screen: ScreenDefinition
  /** The run just started. */
  start: Run
  /** Steps this computer does not capture: they are left for the form. */
  left: string[]
  /** Something is on top (the record a save suggested): the series waits without taking the focus. */
  suspended: boolean
  onRecordSaved: (before: EngineRecord | null, saved: EngineRecord) => void
  /** The sequence ended; `saved` is the last thing it saved. */
  onEnd: (saved: EngineRecord | null) => void
  onOpen: (id: number) => void
  /** Show in the list the records with that value. */
  onShow: (field: string, value: string) => void
  /** Update: it is not there and one can be created with that code. */
  onCreateWith: (prefill: FormValues) => void
}

const asError = (e: unknown) => (e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))

/** A capture sequence in progress: step by step, with its bar, and the form at the end. */
export function SequencePanel(props: Props) {
  const { entry, start } = props
  const { client, appId, info, grants } = useEngine()
  const { text } = useI18n()
  const t = useT()
  const baseOf = useBaseOf()
  const baseName = useBaseName()
  const screen = useScreenWithExpiry(props.screen)
  const inputId = useId()
  // What is denied according to the atoms and according to the record found, as in the record sheet.
  const [deniedByRecord, setDeniedByRecord] = useState<string[]>([])
  const denied = [...new Set([...grants.deniedFields(entry.id), ...deniedByRecord])]
  const deniedKey = denied.join('|')
  const visible = useMemo(() => (screen.fields ?? []).filter((f) => !deniedKey.split('|').includes(f.name)), [screen.fields, deniedKey])
  const fieldOf = (name: string): FieldRule | undefined => visible.find((f) => f.name === name)
  const labelOf = (name: string) => text(fieldOf(name)?.label) || name

  const [run, setRun] = useState<Run>(start)
  const [values, setValues] = useState<FormValues>({})
  const [record, setRecord] = useState<EngineRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const [duplicate, setDuplicate] = useState<{ field: string; value: string; ids: number[] } | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [warning, setWarning] = useState<EngineError | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  // «Cancel sequence» with something captured: the form stays, without a series.
  const [cancelled, setCancelled] = useState(false)
  // The round's files: they are uploaded in their step and linked on save, whether in the final step or in the form.
  const freshFiles = () => new FormFiles(client, appId, entry.id)
  const [files, setFiles] = useState(freshFiles)
  useEffect(() => () => files.discard(), [files])
  // The round's creation: if the final step did not know whether it saved, the form follows the same attempt.
  const freshCreation = () => new Creation(client, appId, entry.id)
  const [creation, setCreation] = useState(freshCreation)
  const lastRead = useRef(-Infinity)
  const now = useRef(run)
  now.current = run

  useEffect(() => {
    if (!justSaved) return
    const timer = setTimeout(() => setJustSaved(false), SAVED_SHOWN_MS)
    return () => clearTimeout(timer)
  }, [justSaved, run.round])

  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // The steps are also the user's capture: they count as an open form, with what they carry in view.
  const { bridge } = useAiPerson()
  const part = useRef<Parameters<typeof bridge.registerForm>[0]>({ screen: entry.id, title: '', report: () => null as never })
  part.current.title = text(screen.title)
  part.current.report = () => {
    const cutter = new Cutter()
    const shown = run.steps.flatMap((s) => fieldOf(s) ?? [])
    return {
      screen: entry.id,
      record: record?.id ?? null,
      read_only: false,
      proposal: null,
      fields: cutter.list(shown, SEE_LIMITS.fields).map((field) => {
        const value = values[field.name]
        const names = files.names(field.name).join(', ')
        return {
          name: field.name,
          label: cutter.text(text(field.label), SEE_LIMITS.label),
          value: isFileFieldType(baseOf(field)) ? cutter.text(names, SEE_LIMITS.cell) : isEmpty(value) ? '' : cutter.text(typeof value === 'string' || typeof value === 'number' ? String(value) : '✓', SEE_LIMITS.cell),
          changed: isFileFieldType(baseOf(field)) ? names !== '' : !isEmpty(value),
          error: null,
        }
      }),
      cut: cutter.cut,
    }
  }
  const stepping = run.phase !== 'form'
  useEffect(() => (stepping ? bridge.registerForm(part.current) : undefined), [bridge, stepping])

  const step = currentStep(run)
  const searching = run.mode === 'update' && step !== null && run.step === 0
  // Only what was captured: a skipped or unfinished step does not empty what the record already has.
  const prefill: FormValues = { ...(run.kept as FormValues), ...Object.fromEntries(Object.entries(values).filter(([, value]) => !isEmpty(value))) }
  const matching = (field: string, value: string) => client.listRecords(appId, entry.id, { filter: [{ field, op: 'eq', value }], limit: MATCH_LIMIT + 1 })

  /** The step from which advancing was requested is still the current one: a late response does not advance twice. */
  const advance = (from: Run, result: 'captured' | 'skipped') => {
    if (now.current !== from) return
    setDuplicate(null)
    setBusy(false)
    setRun(stepDone(from, result))
  }

  const capture = async (field: string, value: WriteValue) => {
    const from = run
    setWarning(null)
    setValues((v) => ({ ...v, [field]: value }))
    if (run.mode === 'create' && run.codes.includes(field) && typeof value === 'string') {
      setBusy(true)
      try {
        const page = await matching(field, value)
        if (!alive.current || now.current !== from) return
        if (page.total > 0 || alreadyRead(from, value)) {
          setBusy(false)
          setDuplicate({ field, value, ids: page.records.map((r) => r.id) })
          return
        }
      } catch (e) {
        if (!alive.current || now.current !== from) return
        // It could not be checked whether it was already there: it is reported, and what was read stays.
        setWarning(asError(e))
      }
    }
    advance(from, 'captured')
  }

  const choose = async (id: number) => {
    const from = run
    setBusy(true)
    try {
      const envelope = await client.getRecord(appId, entry.id, id)
      if (!alive.current || now.current !== from) return
      setRecord(envelope.record)
      setDeniedByRecord(envelope.denied_fields)
      setFound(null)
      setRun(recordFound(from, id, envelope.denied_fields))
    } catch (e) {
      if (alive.current) setFound({ kind: 'error', error: asError(e) })
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const search = async (field: string, value: string) => {
    const from = run
    setBusy(true)
    setFound(null)
    try {
      const page = await matching(field, value)
      if (!alive.current || now.current !== from) return
      const left = page.records.filter((r) => !alreadyUpdated(from, r.id))
      if (page.total > MATCH_LIMIT) setFound({ kind: 'many' })
      else if (page.total === 0) setFound({ kind: 'none', value })
      else if (left.length === 0) setFound({ kind: 'series' })
      else if (left.length === 1) {
        await choose(left[0]!.id)
        return
      } else setFound({ kind: 'several', records: left })
    } catch (e) {
      if (alive.current) setFound({ kind: 'error', error: asError(e) })
    }
    if (alive.current) setBusy(false)
  }

  const onRead = (read: string) => {
    lastRead.current = performance.now()
    if (searching) void search(step!, read)
    else if (step !== null) void capture(step, read)
  }

  const savedRound = (before: EngineRecord | null, saved: EngineRecord) => {
    props.onRecordSaved(before, saved)
    if (cancelled) {
      props.onEnd(saved)
      return
    }
    const formOf = (r: EngineRecord) => Object.fromEntries(visible.map((f) => [f.name, readToForm(baseOf(f), r[f.name] as ReadValue | undefined)]))
    const after = formOf(saved)
    const previous = before ? formOf(before) : {}
    const touched = keepOf(run).filter((k) => !sameValue(previous[k], after[k]))
    const { next } = roundSaved(run, after, touched)
    if (!next) {
      props.onEnd(saved)
      return
    }
    setValues({})
    setFiles(freshFiles())
    setCreation(freshCreation())
    setRecord(null)
    setDeniedByRecord([])
    setError(null)
    setFound(null)
    setJustSaved(true)
    setRun(next)
  }

  // The round that saves by itself: if it cannot, the form stays with its error and nothing is lost.
  const savingRun = useRef<Run | null>(null)
  useEffect(() => {
    if (run.phase !== 'save' || savingRun.current === run) return
    savingRun.current = run
    void (async () => {
      try {
        const uploads = await files.settle()
        if (uploads === 'discarded') return
        if (uploads === 'failed') throw new EngineError(0, 'bad_request', t('file.unsettled'))
        const initial = initialValues(visible, baseOf, record ?? undefined)
        const body = buildWriteValues(record ? 'edit' : 'create', visible, baseOf, { ...initial, ...prefill, ...files.values() }, initial)
        if (record && Object.keys(body).length === 0) {
          setRun(paused(run))
          return
        }
        const saved = await files.save(() => (record ? client.updateRecord(appId, entry.id, record.id, body, record.updated_at).then((envelope) => envelope.record) : creation.save(info, body, (name) => toWriteValue(baseOf(fieldOf(name)!), undefined))))
        if (alive.current) savedRound(record, saved)
      } catch (e) {
        if (!alive.current) return
        setError(asError(e))
        setRun(paused(run))
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  const cancel = () => {
    // With nothing captured in this round it returns to the list; with something, it stays in the form for review.
    if (Object.values(values).every(isEmpty)) {
      props.onEnd(null)
      return
    }
    setDuplicate(null)
    setBusy(false)
    setCancelled(true)
    setRun({ ...run, phase: 'form' })
  }

  const name = text(run.sequence.name)
  if (run.phase === 'form') {
    return (
      <div
        className="sequence"
        onKeyDownCapture={(e) => {
          // A scanner's second Enter, stuck to the one that ended the last step, does not save without the user seeing it.
          if (e.key === 'Enter' && performance.now() - lastRead.current < DOUBLE_END_MS) e.preventDefault()
        }}
      >
        {cancelled ? null : (
          <p className="sequence-bar">
            <strong>{name}</strong>
            {run.sequence.in_series ? <span className="muted">{t('sequence.count', { n: run.saved })}</span> : null}
            <button type="button" onClick={() => setCancelled(true)}>
              {t('sequence.cancel')}
            </button>
          </p>
        )}
        {props.left.length > 0 ? <p className="muted" role="note">{t('sequence.left', { fields: props.left.map(labelOf).join(', ') })}</p> : null}
        {warning ? <EngineErrorNotice error={warning} /> : null}
        <RecordForm
          key={`form:${run.round}`}
          screenId={entry.id}
          title={text(screen.title)}
          fields={screen.fields ?? []}
          record={record ?? undefined}
          deniedFields={denied}
          prefill={prefill}
          initialError={error}
          files={files}
          creation={creation}
          focusSave={!props.suspended}
          onSaved={(saved) => savedRound(record, saved)}
          onUnchanged={(same) => savedRound(same, same)}
          onClose={() => props.onEnd(null)}
        />
      </div>
    )
  }

  const field = step === null ? undefined : fieldOf(step)
  const scans = field !== undefined && (CODE_TYPES.has(baseName(field)) || baseName(field) === 'text')
  const taken = run.steps.filter((s) => values[s] !== undefined && !isEmpty(values[s]))
  const listed = (screen.list?.columns ?? []).filter((c) => fieldOf(c)).slice(0, 2)
  const choiceLabel = (r: EngineRecord) => listed.map((c) => plainText(r[c] as ReadValue | undefined)).filter(Boolean).join(' · ') || `#${r.id}`
  // The buttons are left out of the Tab order: a scanner that ends with Tab must not land on them.
  return (
    <section className="sequence" aria-label={name}>
      <p className="sequence-bar">
        <strong>{step === null ? name : t('sequence.step', { name, i: run.step + 1, n: run.steps.length })}</strong>
        {run.sequence.in_series ? <span className="muted">{t('sequence.count', { n: run.saved })}</span> : null}
      </p>
      {justSaved ? (
        <p className="banner banner-ok" role="status">
          {t('sequence.saved', { n: run.saved })}
        </p>
      ) : null}
      {warning ? <EngineErrorNotice error={warning} /> : null}
      {duplicate ? (
        <div className="banner banner-warn" role="alert">
          <p>{alreadyRead(run, duplicate.value) && duplicate.ids.length === 0 ? t('sequence.series') : t('sequence.duplicate')}</p>
          <button type="button" className="primary" onClick={() => advance(run, 'captured')}>
            {t('sequence.continue')}
          </button>
          {duplicate.ids.length > 0 ? (
            <button type="button" onClick={() => (duplicate.ids.length === 1 ? props.onOpen(duplicate.ids[0]!) : props.onShow(duplicate.field, duplicate.value))}>
              {t('sequence.open')}
            </button>
          ) : null}
        </div>
      ) : null}
      {run.phase === 'save' || scans ? (
        <div className="field">
          <label htmlFor={inputId}>{field ? text(field.label) : t('form.saving')}</label>
          <ScanInput
            id={inputId}
            mode={run.phase === 'save' || busy || props.suspended ? 'busy' : duplicate ? 'alert' : 'ready'}
            focusKey={`${run.round}:${run.step}:${run.phase}:${props.suspended}`}
            onRead={onRead}
            onContinue={() => advance(run, 'captured')}
          />
        </div>
      ) : field ? (
        <div className="field">
          <label htmlFor={inputId}>{text(field.label)}</label>
          <FormFilesContext.Provider value={files}>
            <FieldEditor
              key={`${run.round}:${step}`}
              field={field}
              screenId={entry.id}
              value={values[field.name]}
              original={record?.[field.name] as ReadValue | undefined}
              inputId={inputId}
              onChange={(next) => setValues((v) => ({ ...v, [field.name]: next }))}
            />
          </FormFilesContext.Provider>
        </div>
      ) : null}
      {searching && found ? <FoundNotice found={found} choiceLabel={choiceLabel} onChoose={(id) => void choose(id)} onCreate={may(entry, 'create') ? (value) => props.onCreateWith({ [step!]: value }) : undefined} /> : null}
      {taken.length > 0 ? (
        <dl className="sequence-taken">
          {taken.map((s) => (
            <div key={s}>
              <dt>{labelOf(s)}</dt>
              <dd>{typeof values[s] === 'string' || typeof values[s] === 'number' ? String(values[s]) : '✓'}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="form-actions">
        {field && !scans ? (
          <button type="button" className="primary" disabled={isEmpty(values[field.name])} onClick={() => void capture(field.name, values[field.name]!)}>
            {t('sequence.next')}
          </button>
        ) : null}
        {step !== null && !searching ? (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              files.clear(step)
              setValues(({ [step]: _, ...rest }) => rest)
              advance(run, 'skipped')
            }}
          >
            {t('sequence.skip')}
          </button>
        ) : null}
        <button type="button" tabIndex={-1} disabled={run.phase === 'save'} onClick={cancel}>
          {t('sequence.cancel')}
        </button>
      </div>
    </section>
  )
}

function FoundNotice({ found, choiceLabel, onChoose, onCreate }: { found: Found; choiceLabel: (r: EngineRecord) => string; onChoose: (id: number) => void; onCreate?: (value: string) => void }) {
  const t = useT()
  if (found.kind === 'error') return <EngineErrorNotice error={found.error} />
  return (
    <div className="banner banner-warn" role="alert">
      {found.kind === 'none' ? (
        <>
          <p>{t('sequence.none', { value: found.value })}</p>
          {onCreate ? (
            <button type="button" tabIndex={-1} onClick={() => onCreate(found.value)}>
              {t('sequence.create')}
            </button>
          ) : null}
        </>
      ) : found.kind === 'many' ? (
        <p>{t('sequence.many', { n: MATCH_LIMIT })}</p>
      ) : found.kind === 'series' ? (
        <p>{t('sequence.series')}</p>
      ) : (
        <>
          <p>{t('sequence.several')}</p>
          <ul>
            {found.records.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onChoose(r.id)}>
                  {choiceLabel(r)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
