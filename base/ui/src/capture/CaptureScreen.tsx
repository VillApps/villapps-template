import { useCallback, useEffect, useRef, useState } from 'react'
import { EngineError, hasRule, type AtomEntry, type EngineRecord, type LiveRequest, type Proposal, type RecordPage, type ScreenDefinition, type SequenceDeclaration } from '../../../sdk'
import { useAiPerson, useArrival } from '../ai-person/AiPerson'
import type { ListSeed } from '../ai-person/filterSeed'
import { useEngine } from '../engine/EngineContext'
import { licenseBlock } from '../license/license'
import { LicenseBlockNote } from '../license/LicenseNotice'
import { useI18n, useT } from '../i18n/I18n'
import { useLive } from '../live/Live'
import { seedList } from '../layout/layout'
import { LayoutEditor } from '../layout/LayoutEditor'
import { LayoutGrid } from '../layout/LayoutGrid'
import { useLayout } from '../layout/layouts'
import { PanelHost } from '../panels/PanelHost'
import { may } from './allowed'
import { useBaseName, useScreenWithExpiry } from './columns'
import { DeriveDialog, useSuggest, type Suggestion } from './Derive'
import type { FilterDraft } from './filters'
import { FunctionButtons, useScreenFunctions } from './FunctionButtons'
import { RecordList } from './RecordList'
import { RecordPanel, type OnSaved } from './RecordPanel'
import { SequencePanel } from './SequencePanel'
import { NEW_RECORD_MARK } from './aiMarks'
import { CODE_TYPES, runnableSteps, startRun, type Run, type SequenceMode } from './sequences'
import type { FormValues } from './values'

// `arrival`: the order (from the AI, or «Review») that opened the panel; `proposal`: the one that fills in the form;
// `since`: since which read of the proposals list it can be considered gone; `live`: the live capture being served.
type Panel =
  | { kind: 'closed' }
  | { kind: 'create'; prefill?: FormValues; arrival?: number; proposal?: Proposal; since?: number; live?: LiveRequest }
  | { kind: 'edit'; id: number; readOnly?: boolean; arrival?: number; proposal?: Proposal; since?: number; live?: LiveRequest }
  | { kind: 'sequence'; run: Run; left: string[] }

interface Props {
  entry: AtomEntry
  screen: ScreenDefinition
  /** The filters the list opens with (the screen's pending items). */
  initialDrafts?: FilterDraft[]
}

const NO_RECORDS: EngineRecord[] = []

/** The generic capture screen: the declared list and the create and edit form, derived from `screen.json`. */
export function CaptureScreen({ entry, screen: declared, initialDrafts }: Props) {
  const { client, appId, grants, status } = useEngine()
  const { text } = useI18n()
  const t = useT()
  const baseName = useBaseName()
  const suggest = useSuggest()
  const screen = useScreenWithExpiry(declared)
  const [panel, setPanel] = useState<Panel>({ kind: 'closed' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  // Which filters the list was opened with; `n` rebuilds it when others are requested.
  const [opened, setOpened] = useState<{ drafts: FilterDraft[]; n: number }>({ drafts: initialDrafts ?? [], n: 0 })
  // Pending items opened with the screen already in view only change the list: the open form stays.
  const drafts = useRef(initialDrafts)
  useEffect(() => {
    if (drafts.current === initialDrafts) return
    drafts.current = initialDrafts
    if (!initialDrafts) return
    setSeed(null)
    setOpened((o) => ({ drafts: initialDrafts, n: o.n + 1 }))
  }, [initialDrafts])
  const [page, setPage] = useState<RecordPage | null>(null)
  const { layout, error: layoutError } = useLayout(entry.id)
  // The list is only laid out if it has its own panel: without one it is a single block.
  const [arranging, setArranging] = useState(false)
  const functionEntries = useScreenFunctions(entry.id)
  // The list's checkboxes only appear if some action button chooses records, or if there is an own panel that receives them.
  const picksMany = screen.panel === true || functionEntries.entries.some((e) => e.button.selection === 'many')
  const picks = picksMany || functionEntries.entries.some((e) => e.button.selection !== 'none')
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set())

  const { bridge, proposals, listed, reload: reloadProposals } = useAiPerson()
  const arrival = useArrival(entry.id)
  const live = useLive()
  const [seed, setSeed] = useState<ListSeed | null>(null)
  // If the license is the one that does not allow writing, it says why controls are missing; what is allowed but expired is not denied.
  const offers = screen.allows ?? (['create', 'edit', 'delete'] as const)
  const block = offers.some((a) => !may(entry, a)) ? licenseBlock(status?.license) : null

  // Another screen, another panel.
  useEffect(() => {
    setPanel({ kind: 'closed' })
    setNotice(null)
    setArranging(false)
    setChosen(new Set())
  }, [entry.id])

  // An arrival (the AI takes the user here, or the user reviews a proposal) is fulfilled with the same steps as
  // its buttons. The bridge already checked that no form is open; after a wait it is checked again.
  useEffect(() => {
    if (!arrival) return
    const { key, target } = arrival
    setNotice(null)
    if (target.live) {
      setPanel(target.live.record === null ? { kind: 'create', arrival: key, live: target.live } : { kind: 'edit', id: target.live.record, arrival: key, live: target.live })
      return
    }
    if (target.search !== undefined || target.filter !== undefined || target.order !== undefined || (target.record === undefined && !target.proposal)) {
      setSeed({ key, search: target.search, filter: target.filter as unknown[] | undefined, order: target.order })
    }
    if (!target.proposal) {
      setPanel(target.record === undefined ? { kind: 'closed' } : { kind: 'edit', id: target.record, readOnly: target.read_only, arrival: key })
      return
    }
    let cancelled = false
    client.getProposal(appId, target.proposal).then(
      (proposal) => {
        if (cancelled) return
        if (bridge.formOpen) return arrival.settle('form_open')
        // The list the page has may predate this proposal: only one requested from now on says it is gone.
        const since = reloadProposals()
        setPanel(proposal.record === null ? { kind: 'create', arrival: key, proposal, since } : { kind: 'edit', id: proposal.record, arrival: key, proposal, since })
      },
      (error) => {
        if (cancelled) return
        setNotice(t('proposal.read_failed', { message: error instanceof EngineError ? error.message : String(error) }))
        arrival.settle('window_failed')
      },
    )
    return () => {
      cancelled = true
    }
    // An arrival is fulfilled once: nothing else repeats it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.key])

  // Whatever the user does on the screen while an order arrives takes precedence over the order.
  const take = (next: Panel) => {
    arrival?.settle('show_discarded')
    setNotice(null)
    setPanel(next)
  }

  const asked = panel.kind === 'create' || panel.kind === 'edit' ? panel : undefined
  const proposal = asked?.proposal
  const proposalGone = proposal !== undefined && listed >= asked!.since! && !proposals.some((p) => p.id === proposal.id)
  // It took longer than an arrival is expected to: the request was already dropped and reported, so its form does not open.
  const openedLive = useRef<number | undefined>(undefined)
  const lateLive = asked?.live !== undefined && arrival?.key !== asked.arrival ? asked.arrival : undefined
  useEffect(() => {
    if (lateLive !== undefined && openedLive.current !== lateLive) setPanel({ kind: 'closed' })
  }, [lateLive])
  // The arrival is fulfilled when the form is in view.
  const formReady = () => {
    if (asked?.live) openedLive.current = asked.arrival
    if (arrival && asked?.arrival === arrival.key) arrival.settle('arrived')
  }
  const formFailed = (error: EngineError) => {
    if (asked?.live) {
      live.openFailed(asked.live.id, error)
      close()
    }
    if (arrival && asked?.arrival === arrival.key) arrival.settle('window_failed')
  }
  // The open form's live capture, while the page holds it. When it closes without saving (cancel,
  // opening something else, going to another screen) it is released.
  const attending = asked?.live && live.held?.request.id === asked.live.id ? live.held : undefined
  const liveId = asked?.live?.id
  const { leave } = live
  useEffect(() => (liveId === undefined ? undefined : () => leave(liveId)), [liveId, leave])
  const savedUnheld = useRef(false)
  const discard = async (why: 'proposal.discarded' | 'proposal.nothing_changes') => {
    try {
      await client.discardProposal(appId, proposal!.id)
    } catch (error) {
      // It was no longer there: what the user wanted already happened. Anything else is reported by the form.
      if (!hasRule(error, 'proposal_unknown')) throw error
    }
    setPanel({ kind: 'closed' })
    setNotice(t(why))
    reloadProposals()
  }
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])
  const close = () => setPanel({ kind: 'closed' })

  const savedHere: OnSaved = (of, its, before, saved) => {
    setNotice(`${t('form.saved', { id: saved.id })}${savedUnheld.current ? ` ${t('live.saved_without')}` : ''}`)
    savedUnheld.current = false
    refresh()
    const next = suggest(its, before, saved)
    if (next) setSuggestion(next)
  }
  const deletedHere = (id: number, of: ScreenDefinition) => {
    setNotice(t(of.keeping?.delete === 'retire' ? 'form.retired' : 'form.deleted', { id }))
    refresh()
  }

  const withheld = new Set(grants.deniedFields(entry.id))
  const typeOf = (name: string) => {
    const field = screen.fields?.find((f) => f.name === name)
    return field ? baseName(field) : undefined
  }
  // A sequence shows if at least one step runs here; the update one, if the step that finds the record runs.
  const offered = (['create', 'update'] as SequenceMode[]).flatMap((mode) => {
    if (!may(entry, mode === 'create' ? 'create' : 'edit')) return []
    return ((mode === 'create' ? screen.capture?.sequences : screen.capture?.update) ?? []).flatMap((sequence: SequenceDeclaration) => {
      const steps = runnableSteps(sequence, typeOf, withheld)
      const first = sequence.steps[0]!
      if (steps.run.length === 0 || (mode === 'update' && steps.run[0] !== first)) return []
      return [{ mode, sequence, steps }]
    })
  })
  const startSequence = ({ mode, sequence, steps }: (typeof offered)[number]) => {
    const codes = steps.run.filter((s) => CODE_TYPES.has(typeOf(s)!))
    take({ kind: 'sequence', run: startRun(sequence, mode, steps.run, codes), left: steps.left })
  }

  return (
    <div className="capture">
      <header className="screen-header">
        <div>
          <h1>{text(screen.title)}</h1>
          {screen.description ? <p className="muted">{text(screen.description)}</p> : null}
        </div>
        <div className="screen-actions">
          {layout?.can_arrange && layout.list_blocks.length > 0 && panel.kind === 'closed' && !arranging ? (
            <button
              type="button"
              className="arrange"
              onClick={() => {
                arrival?.settle('show_discarded')
                setNotice(null)
                setArranging(true)
              }}
            >
              {t('layout.arrange.list')}
            </button>
          ) : null}
          {offered.map((o) => (
            <button key={`${o.mode}:${o.sequence.id}`} type="button" className="sequence-start" disabled={panel.kind === 'sequence'} onClick={() => startSequence(o)}>
              {text(o.sequence.name)}
              {o.mode === 'update' ? <small> {t('sequence.updates')}</small> : null}
            </button>
          ))}
          {may(entry, 'create') ? (
            <button type="button" className="primary" data-villapps-base={NEW_RECORD_MARK} onClick={() => take({ kind: 'create' })}>
              {t('screen.new')}
            </button>
          ) : null}
        </div>
      </header>
      {block ? <LicenseBlockNote block={block} /> : null}
      {notice ? (
        <p className="banner banner-ok" role="status">
          {notice}
        </p>
      ) : null}
      {layoutError && screen.panel === true ? (
        <p className="muted" role="note" title={layoutError.message}>
          {t('layout.failed')}
        </p>
      ) : null}
      {arranging && layout ? (
        <LayoutEditor
          screenId={entry.id}
          part="list"
          start={layout.list?.blocks ?? seedList(layout.list_blocks)}
          available={layout.list_blocks}
          labelOf={(block) => t(`layout.block.${block}`)}
          owned={layout.list?.origin === 'owner'}
          onDone={(done) => {
            setArranging(false)
            setNotice(done)
          }}
        />
      ) : null}
      {/* While it is laid out, the list stays mounted: its filters and what is checked remain there. */}
      <div className="capture-live" hidden={arranging}>
      <FunctionButtons
        entries={functionEntries.entries}
        error={functionEntries.error}
        ids={[...chosen]}
        screenId={entry.id}
        onFinished={refresh}
      />
      <div className={panel.kind === 'closed' ? 'capture-body' : 'capture-body with-panel'}>
        <LayoutGrid part="list" blocks={layout?.list?.blocks ?? null} contents={[{ block: 'table', node: (
        <RecordList
          key={opened.n}
          screenId={entry.id}
          screen={screen}
          refreshKey={refreshKey}
          selectedId={panel.kind === 'edit' ? panel.id : null}
          selection={picks ? { ids: chosen, many: picksMany, onChange: setChosen } : undefined}
          initialDrafts={opened.drafts}
          onPage={setPage}
          onSelect={(r) => take({ kind: 'edit', id: r.id })}
          seed={seed}
          onSeeded={(key, ok) => {
            if (arrival?.key === key && arrival.target.record === undefined && !arrival.target.proposal) arrival.settle(ok ? 'arrived' : 'window_failed')
          }}
        />
        ) }, ...(screen.panel === true ? [{ block: 'panel', node: (
        <div className="own-panel" data-own-view>
          <PanelHost
            screenId={entry.id}
            screen={screen}
            resetKey={`${entry.id}:${entry.fingerprint}`}
            selection={{ ids: [...chosen], records: (page?.records ?? NO_RECORDS).filter((r) => chosen.has(r.id)) }}
            refresh={refresh}
          />
        </div>
        ) }] : [])]} />
        {panel.kind === 'create' || panel.kind === 'edit' ? (
          <aside className="panel">
            <RecordPanel
              // With a live capture the form is another one: opening «New» or the same record does not keep its own.
              key={`${panel.kind === 'edit' ? panel.id : proposal ? `create:${proposal.id}` : 'create'}:${panel.live?.id ?? ''}`}
              entry={entry}
              screen={screen}
              recordId={panel.kind === 'edit' ? panel.id : null}
              prefill={panel.kind === 'create' ? panel.prefill : undefined}
              token={panel}
              readOnly={panel.kind === 'edit' && panel.readOnly === true}
              proposal={proposal}
              proposalGone={proposalGone}
              onDiscardProposal={discard}
              live={
                attending && {
                  ...attending,
                  busy: live.busy !== null,
                  onDecline: () => void live.decline(attending.request),
                  onFrozen: () => live.expire(attending.request.id, 'record_gone'),
                  onSaved: (fulfilled) => {
                    savedUnheld.current = !fulfilled
                    if (fulfilled) live.finish(attending.request.id)
                    else live.leave(attending.request.id)
                  },
                }
              }
              onReady={formReady}
              onFailed={formFailed}
              onSaved={(of, its, before, saved) => {
                // With details, a newly created record stays open: its rows can now be captured.
                setPanel(before === null && (its.details?.length ?? 0) > 0 ? { kind: 'edit', id: saved.id } : { kind: 'closed' })
                savedHere(of, its, before, saved)
                if (proposal) reloadProposals()
              }}
              onDeleted={(id, of) => {
                close()
                deletedHere(id, of)
              }}
              onChildSaved={savedHere}
              onChildDeleted={deletedHere}
              onClose={close}
            />
          </aside>
        ) : null}
        {panel.kind === 'sequence' ? (
          <aside className="panel">
            <SequencePanel
              entry={entry}
              screen={screen}
              start={panel.run}
              left={panel.left}
              suspended={suggestion !== null}
              onRecordSaved={(before, saved) => savedHere(entry, screen, before, saved)}
              onEnd={close}
              onOpen={(id) => setPanel({ kind: 'edit', id })}
              onShow={(field, value) => {
                close()
                setSeed(null)
                setOpened((o) => ({ drafts: [{ field, op: 'eq', value, value2: '' }], n: o.n + 1 }))
              }}
              onCreateWith={(prefill) => setPanel({ kind: 'create', prefill })}
            />
          </aside>
        ) : null}
      </div>
      </div>
      {suggestion ? (
        <DeriveDialog
          suggestion={suggestion}
          onDone={(id) => {
            setSuggestion(null)
            if (id !== null) setNotice(t('form.saved', { id }))
            refresh()
          }}
        />
      ) : null}
    </div>
  )
}
