import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { EngineError, hasRule, keepingRule, liveSaveRefused, SEE_LIMITS, type EngineRecord, type ErrorDetail, type FieldRule, type LiveRequest, type Proposal, type ReadValue, type SaveOptions, type WriteValue } from '../../../sdk'
import { FormFiles, FormFilesContext } from '../fields/formFiles'
import { actorLabel } from '../activity/actorLabel'
import { useAiPerson } from '../ai-person/AiPerson'
import { ProposalMark, startValues } from '../ai-person/ProposalMark'
import { Cutter, fieldText } from '../ai-person/see'
import { useBaseOf, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { focusControl, LiveMark } from '../live/LiveMark'
import { FormLayout, type BlockContent } from '../layout/LayoutGrid'
import { FieldEditor } from '../registry'
import { DetailLine } from '../permissions/EngineErrorNotice'
import { WithheldField } from '../permissions/Withheld'
import { Expiry } from './Expiry'
import { Creation, SavedUnreadable } from './creation'
import { useToday } from './useToday'
import { buildWriteValues, initialValues, isEmpty, mapErrors, sameValue, toWriteValue, type FormValues } from './values'

/** The live capture a form serves. */
export interface FormLive {
  request: LiveRequest
  holder: string
  /** It is no longer this page's: it is saved anyway, as the user's. */
  lost: boolean
  busy: boolean
  onDecline: () => void
  /** It was saved; `fulfilled`: with the request, or without it because it was no longer open. */
  onSaved: (fulfilled: boolean) => void
}

interface Props {
  screenId: string
  title: string
  fields: FieldRule[]
  /** The record being edited; without it, one is created. */
  record?: EngineRecord
  /** Fields the engine does not let the caller see: they are shown as reserved (never as empty) and are not sent. */
  deniedFields?: string[]
  readOnly?: boolean
  /** Still mounted but not in view: its editors release the camera, the recording and the device. */
  away?: boolean
  canDelete?: boolean
  /** The AI proposal that fills it in; nothing is saved until the user saves. */
  proposal?: Proposal
  /** The proposal no longer waits (it was withdrawn or discarded elsewhere): what is saved is the user's. */
  proposalGone?: boolean
  onDiscardProposal?: (why: 'proposal.discarded' | 'proposal.nothing_changes') => Promise<void>
  /** The live capture being served: its field is marked and saving counts it as done. */
  live?: FormLive
  /** Values already set on create (e.g. which record it corrects): they are sent and their fields are not shown. */
  preset?: FormValues
  /** The screen withdraws instead of deleting (`keeping.delete`): it says «withdraw». */
  retires?: boolean
  /** What was captured can no longer be saved (its record is frozen) but stays in view: it says so. */
  kept?: boolean
  /** The engine rejected because the record is already frozen: whoever shows it reads it again. */
  onFrozen?: () => void
  onSaved: (record: EngineRecord) => void
  onDeleted?: (id: number) => void
  onClose: () => void
  /** Values the form opens with without saving them (a suggested record, an already linked row, a sequence). */
  prefill?: FormValues
  /** The label of the close-without-saving button; by default, «Cancel». */
  closeLabel?: string
  /** The heading; by default, the create or edit one. */
  heading?: string
  /** Edit without changing anything and save: by default it closes. */
  onUnchanged?: (record: EngineRecord) => void
  /** The rejection of a save that was not made from here (a sequence that saves by itself). */
  initialError?: EngineError | null
  /** The files that were already being uploaded (a sequence's steps); they belong to whoever gives them and that one cancels them. */
  files?: FormFiles
  /** The creation that was already being attempted (a sequence that saves by itself). */
  creation?: Creation
  /** The focus goes to the save button. */
  focusSave?: boolean
  /** The detail panels, if the record layout also arranges them. */
  details?: BlockContent[]
}

export function RecordForm(props: Props) {
  const { client, appId, info } = useEngine()
  const { text, language } = useI18n()
  const t = useT()
  const baseOf = useBaseOf()
  const formId = useId()
  const visible = useMemo(() => props.fields.filter((f) => !(props.deniedFields ?? []).includes(f.name)), [props.fields, props.deniedFields])
  const withheld = useMemo(() => new Set(props.deniedFields ?? []), [props.deniedFields])
  const initial = useMemo(() => initialValues(visible, baseOf, props.record), [visible, baseOf, props.record])
  const today = useToday()
  const [values, setValues] = useState<FormValues>(() => (props.proposal ? startValues(props.proposal, initial) : { ...initial, ...props.prefill, ...props.preset }))
  const [first] = useState(() => (props.initialError ? mapErrors(props.initialError, new Set(visible.map((f) => f.name))) : null))
  const [fieldErrors, setFieldErrors] = useState<Map<string, ErrorDetail[]>>(first?.byField ?? new Map())
  const [general, setGeneral] = useState<ErrorDetail[]>(first?.general ?? [])
  const [banner, setBanner] = useState<string | null>(props.initialError?.message ?? null)
  // It was already saved and there is no record to show: saving again would be pointless, only closing is left.
  const [stored, setStored] = useState<number | null>(props.initialError instanceof SavedUnreadable ? props.initialError.record : null)
  const saveButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (props.focusSave) saveButton.current?.focus()
  }, [props.focusSave])
  const [saving, setSaving] = useState(false)
  // While waiting for uploads nothing is saved yet: it can be cancelled.
  const [uploading, setUploading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editing = props.record !== undefined
  const preset = props.preset ?? {}
  const removal = props.retires ? 'form.retire' : 'form.delete'
  // The files uploaded from this form: closing it without saving cancels them.
  const [own] = useState(() => (props.files ? null : new FormFiles(client, appId, props.screenId)))
  useEffect(() => () => own?.discard(), [own])
  const files = props.files ?? own!
  const creation = useRef(props.creation ?? null)
  creation.current ??= new Creation(client, appId, props.screenId)
  const proposal = props.proposal
  const live = props.live
  // The requested field, if the user captured it again even though the value is the same (the same code, the same point).
  const recaptured = useRef(false)
  // It was saved without the request (it was no longer open) and the response was lost: if it turns out it was saved, that is what is said.
  const unheld = useRef(false)

  // The open form is noted in the AI bridge with the user: nothing replaces it and, if asked what is on
  // screen, it says what is seen (a reserved field is not here).
  const { bridge } = useAiPerson()
  const form = useRef<HTMLFormElement>(null)
  const part = useRef<Parameters<typeof bridge.registerForm>[0]>({ screen: props.screenId, title: props.title, report: () => null as never })
  part.current.title = props.title
  part.current.report = () => {
    const cutter = new Cutter()
    const current = { ...values, ...files.values() }
    const words = { yes: t('field.boolean.yes'), no: t('field.boolean.no') }
    return {
      screen: props.screenId,
      record: props.record?.id ?? null,
      read_only: props.readOnly === true,
      proposal: proposal?.id ?? null,
      fields: cutter.list(visible.filter((field) => !(field.name in preset)), SEE_LIMITS.fields).map((field) => {
        const editor = form.current?.querySelector(`[data-field="${field.name}"]`)
        const errors = (fieldErrors.get(field.name) ?? []).map((d) => d.message).join(' ')
        return {
          name: field.name,
          label: cutter.text(text(field.label), SEE_LIMITS.label),
          value: editor ? cutter.text(fieldText(editor, words), SEE_LIMITS.cell) : '',
          changed: !sameValue(current[field.name], initial[field.name]),
          error: errors === '' ? null : cutter.text(errors, SEE_LIMITS.error),
        }
      }),
      cut: cutter.cut,
    }
  }
  useEffect(() => bridge.registerForm(part.current), [bridge])
  // The requested field is shown and takes the focus; the user presses its button.
  const asked = live?.request.field
  // When denied, its button goes away: the focus stays on that field if it is not already elsewhere.
  const lastAsked = useRef(asked)
  useEffect(() => {
    const name = asked ?? lastAsked.current
    lastAsked.current = asked
    const box = name === undefined ? null : form.current?.querySelector<HTMLElement>(`[data-field="${name}"]`)
    if (!box || (asked === undefined && document.activeElement !== document.body)) return
    box.scrollIntoView?.({ block: 'center' })
    return focusControl(box)
  }, [asked])

  const fail = (error: unknown) => {
    if (error instanceof SavedUnreadable) {
      setStored(error.record)
      return
    }
    const failure = error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error))
    if (keepingRule(failure) === 'record_frozen') props.onFrozen?.()
    const mapped = mapErrors(failure, new Set(visible.map((f) => f.name).filter((name) => !(name in preset))))
    setFieldErrors(mapped.byField)
    setGeneral(mapped.general)
    setBanner(failure.message)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setFieldErrors(new Map())
    setGeneral([])
    setBanner(null)
    setUploading(true)
    try {
      const uploads = await files.settle()
      setUploading(false)
      if (uploads === 'discarded') return
      if (uploads === 'failed') {
        setBanner(t('file.unsettled'))
        return
      }
      const body = buildWriteValues(editing ? 'edit' : 'create', visible, baseOf, { ...values, ...files.values() }, initial)
      if (live && recaptured.current && !(live.request.field in body)) {
        const field = visible.find((f) => f.name === live.request.field)
        if (field && !isEmpty(values[field.name])) body[field.name] = toWriteValue(baseOf(field), values[field.name])
      }
      if (live && !live.lost && isEmpty(body[live.request.field])) {
        // Without what is requested there is nothing to take as done: it captures it, or denies the request and saves the rest.
        setFieldErrors(new Map([[live.request.field, [{ rule: 'live_field_missing', message: t('live.fill') }]]]))
        setBanner(t('live.fill'))
        return
      }
      if (editing && Object.keys(body).length === 0) {
        // A proposal with which the record is already as it wanted is not saved: it is discarded and reported.
        if (proposal && !props.proposalGone) await props.onDiscardProposal?.('proposal.nothing_changes')
        else if (props.onUnchanged) props.onUnchanged(props.record!)
        else props.onClose()
        return
      }
      const write = (options: SaveOptions) =>
        editing
          ? client.updateRecord(appId, props.screenId, props.record!.id, body, props.record!.updated_at, options).then((envelope) => envelope.record)
          : creation.current!.save(info, body, (name) => toWriteValue(baseOf(visible.find((f) => f.name === name)!), undefined), options)
      let fulfilled = !unheld.current
      const first: SaveOptions = live ? { live: { id: live.request.id, holder: live.holder } } : proposal && !props.proposalGone ? { proposal: proposal.id } : {}
      const saved = await files.save(() => write(first).catch((error) => {
        // The request was no longer open: what was captured is saved anyway, once and without it, and reported.
        if (live && liveSaveRefused(error)) {
          fulfilled = false
          return write({}).catch((e) => {
            unheld.current ||= !(e instanceof EngineError) || e.status === 0 || e.status >= 500
            throw e
          })
        }
        // The proposal went away while the user was reviewing it: what they have in front of them is saved as theirs.
        if (proposal && hasRule(error, 'proposal_gone')) return write({})
        throw error
      }))
      creation.current = null
      live?.onSaved(fulfilled)
      props.onSaved(saved)
    } catch (error) {
      fail(error)
    } finally {
      setUploading(false)
      setSaving(false)
    }
  }

  const discard = async () => {
    setSaving(true)
    setBanner(null)
    try {
      await props.onDiscardProposal?.('proposal.discarded')
    } catch (error) {
      fail(error)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    setSaving(true)
    setBanner(null)
    try {
      await client.deleteRecord(appId, props.screenId, props.record!.id, props.record!.updated_at)
      props.onDeleted?.(props.record!.id)
    } catch (error) {
      setConfirmDelete(false)
      fail(error)
    } finally {
      setSaving(false)
    }
  }

  // What the layout cannot hide now: a field with an error and one that arrived with a proposed value.
  const shown = new Set([...fieldErrors.keys(), ...(live ? [live.request.field] : []), ...Object.keys(proposal?.values ?? {}), ...Object.keys(props.prefill ?? {}).filter((name) => !isEmpty(props.prefill![name]))])
  // The read value the editor shows with its text: the one the AI proposed while it is the chosen one, or the record's.
  const originalOf = (name: string): ReadValue | undefined =>
    proposal && name in proposal.shown_values && sameValue(values[name], proposal.values[name] as WriteValue) ? (proposal.shown_values[name] as ReadValue) : (props.record?.[name] as ReadValue | undefined)

  if (stored !== null)
    return (
      <div className="record-form">
        <p className="banner banner-ok" role="status">
          {t('form.saved_unreadable', { id: stored })}
        </p>
        <div className="form-actions">
          <button type="button" className="primary" onClick={props.onClose}>
            {t('form.close')}
          </button>
        </div>
      </div>
    )

  const disabled = saving || props.away === true || props.readOnly === true

  return (
    <form ref={form} className="record-form" aria-labelledby={`${formId}__heading`} onSubmit={submit} noValidate>
      <h2 id={`${formId}__heading`}>{props.heading ?? (editing ? t('form.edit', { title: props.title, id: props.record!.id }) : t('form.create', { title: props.title }))}</h2>
      {editing ? (
        <p className="muted record-meta">
          {t('form.meta', { by: actorLabel(props.record!.updated_by, t), at: new Date(props.record!.updated_at).toLocaleString(language) })}
        </p>
      ) : null}
      {proposal ? (
        <div className="banner banner-ai" role="status" data-proposal={proposal.id}>
          <strong>{proposal.client ? t('proposal.banner_named', { name: proposal.client.name }) : t('proposal.banner')}</strong>{' '}
          {props.proposalGone ? t('proposal.gone') : t('proposal.banner_hint')}{' '}
          {props.proposalGone ? null : (
            <button type="button" onClick={discard} disabled={saving}>
              {t('proposal.discard')}
            </button>
          )}
        </div>
      ) : null}
      {live ? (
        <div className="banner banner-ai" role="status" data-live={live.request.id}>
          <strong>{t('live.form', { what: t(`live.kind.${live.request.kind}`) })}</strong> {live.lost && !saving ? t('live.lost') : t('live.form_hint')}{' '}
          {live.lost ? null : (
            <button type="button" onClick={live.onDecline} disabled={saving || live.busy}>
              {t('live.decline')}
            </button>
          )}
        </div>
      ) : null}
      {banner ? (
        <div className="banner banner-error" role="alert">
          <strong>{banner}</strong> {props.kept ? t('live.kept') : null}
          {general.length > 0 ? (
            <ul>
              {general.map((d, i) => (
                <li key={i}>
                  <DetailLine detail={d} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <FormFilesContext.Provider value={files}>
      <FormLayout screenId={props.screenId} shown={shown} details={props.details}>
      {props.fields.filter((field) => !(field.name in preset)).map((field) => {
        if (withheld.has(field.name)) return <WithheldField key={field.name} name={field.name} title={text(field.label)} screenId={props.screenId} recordId={props.record?.id} />
        const errors = fieldErrors.get(field.name) ?? []
        const inputId = `${formId}-f-${field.name}`
        const errorId = `${inputId}-error`
        const markId = `${inputId}-live`
        const mark = live?.request.field === field.name ? live.request.kind : null
        return (
          <div className={`field${errors.length > 0 ? ' has-error' : ''}${mark ? ' live-asked' : ''}`} key={field.name} data-field={field.name}>
            <label htmlFor={inputId}>
              {text(field.label)}
              {field.required ? <span className="required" aria-hidden="true"> *</span> : null}
            </label>
            <FieldEditor
              field={field}
              screenId={props.screenId}
              value={values[field.name]}
              original={originalOf(field.name)}
              disabled={disabled}
              invalid={errors.length > 0}
              inputId={inputId}
              describedBy={[mark && markId, errors.length > 0 && errorId].filter(Boolean).join(' ') || undefined}
              onChange={(next) => {
                if (field.name === live?.request.field) recaptured.current = true
                setValues((previous) => ({ ...previous, [field.name]: next }))
              }}
            />
            {mark ? <LiveMark id={markId} kind={mark} /> : null}
            <Expiry field={field} value={values[field.name]} today={today} />
            {proposal ? <ProposalMark proposal={proposal} field={field.name} value={values[field.name]} disabled={disabled} onUse={() => setValues((previous) => ({ ...previous, [field.name]: proposal.values[field.name] as WriteValue }))} /> : null}
            {errors.length > 0 ? (
              <div className="field-error" id={errorId} role="alert">
                {errors.map((d, i) => (
                  <p key={i}>
                    {d.message} <code className="rule">{d.rule}</code>
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        )
      })}
      </FormLayout>
      </FormFilesContext.Provider>
      <div className="form-actions">
        {props.readOnly ? null : (
          <button type="submit" ref={saveButton} className="primary" disabled={saving}>
            {saving ? t('form.saving') : t('form.save')}
          </button>
        )}
        <button type="button" onClick={props.onClose} disabled={saving && !uploading}>
          {props.closeLabel ?? (props.readOnly ? t('form.close') : t('form.cancel'))}
        </button>
        {editing && props.canDelete ? (
          confirmDelete ? (
            <span className="confirm">
              <span>{t(`${removal}.ask`)}</span>
              <button type="button" className="danger" onClick={remove} disabled={saving}>
                {t(`${removal}.confirm`)}
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} disabled={saving}>
                {t('form.cancel')}
              </button>
            </span>
          ) : (
            <button type="button" className="danger" onClick={() => setConfirmDelete(true)} disabled={saving}>
              {t(removal)}
            </button>
          )
        ) : null}
      </div>
    </form>
  )
}

