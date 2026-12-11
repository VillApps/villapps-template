import { useEffect, useRef, useState } from 'react'
import { EngineError, type AtomEntry, type EngineRecord, type Proposal, type RecordKeeping, type ScreenDefinition } from '../../../sdk'
import { useBaseOf, useEngine } from '../engine/EngineContext'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { useI18n, useT } from '../i18n/I18n'
import { FrozenNotice } from '../keeping/FrozenNotice'
import { KeptRecord } from '../keeping/KeptRecord'
import { may } from './allowed'
import { useBaseName, useScreenWithExpiry } from './columns'
import { DetailPanels, useDetails, type VisibleDetail } from './DetailPanels'
import { RecordForm, type FormLive } from './RecordForm'
import { detailBlock, isDetailBlock, isWideType, seedForm } from '../layout/layout'
import { LayoutEditor } from '../layout/LayoutEditor'
import { useLayout } from '../layout/layouts'
import type { FormValues } from './values'

/** A saved record, with the one that was there before (to know what changed). */
export type OnSaved = (entry: AtomEntry, screen: ScreenDefinition, before: EngineRecord | null, saved: EngineRecord) => void

interface Props {
  entry: AtomEntry
  screen: ScreenDefinition
  /** The record being opened, or `null` to create one. */
  recordId: number | null
  prefill?: FormValues
  /** View only, even if the user can edit (that is how the AI's order opened it). */
  readOnly?: boolean
  /** The AI proposal that fills in the record sheet. */
  proposal?: Proposal
  proposalGone?: boolean
  onDiscardProposal?: (why: 'proposal.discarded' | 'proposal.nothing_changes') => Promise<void>
  /** The form is already in view, or the record could not be read. */
  onReady?: () => void
  onFailed?: (error: EngineError) => void
  /** The live capture being served; `onFrozen`, if the record is already frozen. */
  live?: FormLive & { onFrozen: () => void }
  /** Changes to read the open record again. */
  token?: unknown
  onSaved: OnSaved
  /** It was deleted, or withdrawn if its screen withdraws (`screen.keeping.delete`). */
  onDeleted: (id: number, screen: ScreenDefinition) => void
  /** A row of a detail was saved or deleted: the record sheet stays open. */
  onChildSaved: OnSaved
  onChildDeleted: (id: number, screen: ScreenDefinition) => void
  onClose: () => void
  /** The title of the screen to return to, if this sheet was opened from a detail. */
  backTo?: string
}

/** A record's sheet: its form and its detail panels. A detail's row opens on top, with a way back. */
export function RecordPanel({ entry, screen: declared, recordId, prefill, readOnly, proposal, proposalGone, onDiscardProposal, onReady, onFailed, live, token, onSaved, onDeleted, onChildSaved, onChildDeleted, onClose, backTo }: Props) {
  const { client, appId, grants } = useEngine()
  const { text } = useI18n()
  const t = useT()
  const baseOf = useBaseOf()
  const screen = useScreenWithExpiry(declared)
  const details = useDetails(screen)
  const baseName = useBaseName()
  const { layout, error: layoutError } = useLayout(entry.id)
  const [arranging, setArranging] = useState(false)
  const [arranged, setArranged] = useState<string | null>(null)
  const [record, setRecord] = useState<EngineRecord | null>(null)
  // How the open record is saved: it only comes if it is frozen.
  const [keeping, setKeeping] = useState<RecordKeeping | null>(null)
  const [rereads, setRereads] = useState(0)
  // The form that was serving a capture and could no longer be saved (it froze): it is not rebuilt, so that what was captured stays
  // in view, and it is only read from now on.
  const [kept, setKept] = useState<string | null>(null)
  const keptForm = useRef(kept)
  const attended = useRef(false)
  if (live) attended.current = true
  const [deniedByRecord, setDeniedByRecord] = useState<string[]>([])
  // The permissions the open record was read with: the form is rebuilt when the new read arrives.
  const [readWith, setReadWith] = useState('')
  const [openError, setOpenError] = useState<EngineError | null>(null)
  const [child, setChild] = useState<{ of: VisibleDetail; id: number | null } | null>(null)
  const [childWrites, setChildWrites] = useState(0)
  // What is denied according to the atoms and according to the record read: the engine says it in both and what it says prevails.
  const deniedFields = [...new Set([...grants.deniedFields(entry.id), ...deniedByRecord])]
  // When the user changes the permissions, the open record is read again and the form is rebuilt with it:
  // a field that is granted again arrives with its value, and one that is denied stops being shown.
  const grantsKey = [...grants.denied].sort().join('|')

  // To edit, the whole record is read (the list only brings the declared columns).
  useEffect(() => {
    if (recordId === null) return
    let cancelled = false
    client
      .getRecord(appId, entry.id, recordId)
      .then((envelope) => {
        if (cancelled) return
        setRecord(envelope.record)
        setKeeping(envelope.keeping ?? null)
        setDeniedByRecord(envelope.denied_fields)
        setReadWith(grantsKey)
        setOpenError(null)
      })
      .catch((e) => {
        if (cancelled || (keptForm.current !== null && !(e instanceof EngineError && e.status === 403))) return
        setOpenError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
      })
    return () => {
      cancelled = true
    }
  }, [client, appId, entry.id, recordId, token, grantsKey, rereads])

  const told = useRef({ onReady, onFailed })
  told.current = { onReady, onFailed }
  const ready = recordId === null || record !== null
  useEffect(() => {
    if (recordId !== null && openError) told.current.onFailed?.(openError)
    else if (ready) told.current.onReady?.()
  }, [recordId, openError, ready])

  const frozen = keeping !== null
  const frozenLive = useRef(live?.onFrozen)
  frozenLive.current = live?.onFrozen
  const attending = live !== undefined
  useEffect(() => {
    if (attending && frozen) frozenLive.current?.()
  }, [attending, frozen])

  const formKey = kept ?? `${record ? `${record.id}:${record.updated_at}:${readWith}:${keeping?.frozen_at ?? ''}` : 'create'}:${proposal?.id ?? ''}`
  const onFrozen = () => {
    if (attended.current) {
      keptForm.current = formKey
      setKept(formKey)
    }
    setRereads((n) => n + 1)
  }

  const position = screen.details_position ?? 'below'
  // A detail's new row already comes linked to this record.
  const linked = (of: VisibleDetail): FormValues => {
    const field = of.screen.fields?.find((f) => f.name === of.detail.by)
    return field && recordId !== null && ['relation', 'integer'].includes(baseOf(field)) ? { [of.detail.by]: recordId } : {}
  }

  const renderDetails = (only: VisibleDetail[]) => (
    <DetailPanels refreshKey={childWrites} screenId={entry.id} recordId={recordId} details={only} onOpen={(of, id) => setChild({ of, id })} onNew={(of) => setChild({ of, id: null })} />
  )
  // With the sheet laid out, the details are blocks of its own (two on the same screen share a block). A new record
  // has no rows to show: its details stay at the foot, which says so.
  const form = layout?.form ?? null
  const inForm = form !== null && recordId !== null
  const detailBlocks = inForm
    ? [...new Set(details.map((d) => d.detail.screen))].map((id) => ({ block: detailBlock(id), node: renderDetails(details.filter((d) => d.detail.screen === id)) }))
    : undefined
  const hiddenBlocks = new Set(form?.blocks.filter((b) => b.hidden).map((b) => b.block))
  const footDetails = inForm ? [] : details.filter((d) => !hiddenBlocks.has(detailBlock(d.detail.screen)))
  const labelOf = (block: string): string => {
    if (!isDetailBlock(block)) return text(screen.fields?.find((f) => f.name === block)?.label) || block
    const titles = details.filter((d) => detailBlock(d.detail.screen) === block).map((d) => text(d.detail.title ?? d.screen.title))
    return titles.length > 0 ? titles.join(' · ') : block
  }
  const isWide = (name: string) => {
    const field = screen.fields?.find((f) => f.name === name)
    return field === undefined || isWideType(baseName(field))
  }

  return (
    <>
      {arranging && layout ? (
        <LayoutEditor
          screenId={entry.id}
          part="form"
          start={form?.blocks ?? seedForm(layout.form_blocks, isWide, position)}
          available={layout.form_blocks}
          labelOf={labelOf}
          owned={form?.origin === 'owner'}
          onDone={(notice) => {
            setArranging(false)
            setArranged(notice)
          }}
        />
      ) : null}
      {child ? (
        <RecordPanel
          key={`${child.of.entry.id}:${child.id ?? 'new'}`}
          entry={child.of.entry}
          screen={child.of.screen}
          recordId={child.id}
          prefill={child.id === null ? linked(child.of) : undefined}
          backTo={text(screen.title)}
          onSaved={(...saved) => {
            setChild(null)
            setChildWrites((n) => n + 1)
            onChildSaved(...saved)
          }}
          onDeleted={(id, of) => {
            setChild(null)
            setChildWrites((n) => n + 1)
            onChildDeleted(id, of)
          }}
          onChildSaved={onChildSaved}
          onChildDeleted={onChildDeleted}
          onClose={() => setChild(null)}
        />
      ) : null}
      {/* The sheet below stays mounted: what was typed in it is not lost while a row is shown. */}
      <div className={`record-panel details-${footDetails.length > 0 && !form ? position : 'none'}`} hidden={child !== null || arranging}>
        {backTo ? (
          <button type="button" className="back" onClick={onClose}>
            {t('details.back', { title: backTo })}
          </button>
        ) : null}
        {layout?.can_arrange && layout.form_blocks.length > 0 && backTo === undefined ? (
          <button
            type="button"
            className="arrange"
            onClick={() => {
              setArranged(null)
              setArranging(true)
            }}
          >
            {t('layout.arrange.form')}
          </button>
        ) : null}
        {arranged ? (
          <p className="banner banner-ok" role="status">
            {arranged}
          </p>
        ) : null}
        {layoutError ? (
          <p className="muted" role="note" title={layoutError.message}>
            {t('layout.failed')}
          </p>
        ) : null}
        {recordId !== null && openError ? (
          <EngineErrorNotice error={openError}>
            <button type="button" onClick={onClose}>
              {t('form.close')}
            </button>
          </EngineErrorNotice>
        ) : recordId !== null && record === null ? (
          <p className="muted">{t('list.loading')}</p>
        ) : (
          <>
            {keeping ? <FrozenNotice entry={entry} keeping={keeping} /> : null}
            <RecordForm
              key={formKey}
              screenId={entry.id}
              title={text(screen.title)}
              fields={screen.fields ?? []}
              record={record ?? undefined}
              deniedFields={deniedFields}
              prefill={prefill}
              readOnly={readOnly === true || keeping !== null || kept !== null || (record !== null && !may(entry, 'edit'))}
              away={child !== null || arranging}
              canDelete={readOnly !== true && keeping === null && kept === null && may(entry, 'delete')}
              retires={screen.keeping?.delete === 'retire'}
              kept={kept !== null}
              onFrozen={onFrozen}
              proposal={proposal}
              proposalGone={proposalGone}
              onDiscardProposal={onDiscardProposal}
              live={live}
              onSaved={(saved) => onSaved(entry, screen, record, saved)}
              onDeleted={(id) => onDeleted(id, screen)}
              onClose={onClose}
              details={detailBlocks}
            />
            {record ? <KeptRecord key={record.id} entry={entry} screen={screen} record={record} keeping={keeping} /> : null}
            {renderDetails(footDetails)}
          </>
        )}
      </div>
    </>
  )
}
