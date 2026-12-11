import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { appWindow, EngineError, keepingRule, outcomeOf, toExportError, type ErrorDetail, type RecordEnvelope, type VillappsWindow } from '../../../sdk'
import { actorLabel } from '../activity/actorLabel'
import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { problemText } from '../exports/ExportMenu'
import { useI18n, useT } from '../i18n/I18n'
import { FieldCell } from '../registry'
import './keeping.css'

export interface UsePrintRecords {
  /**
   * Asks the engine for those records to print them (it notes it if the screen requires it) and opens the system print
   * dialog: through the app window if there is one.
   */
  print: (screen: string, records: number[]) => Promise<void>
  /** What is printed: the view paints it wherever (it is not seen on screen). */
  sheet: ReactNode
  /** Waiting for the engine, for the sheet to finish painting or for the window to answer. */
  busy: boolean
  /**
   * What did not go well, in its words: the engine did not deliver them, the window did not print or a value could not
   * be shown.
   */
  error: EngineError | null
  /** What is not an error but must be said: the person closed the dialog and nothing was printed. */
  notice: string | null
}

/** The class with which the sheet is the only thing that comes out on paper. */
const PRINTING = 'printing-records'
/** How long to wait for the sheet to finish painting, in ms. */
const READY_MS = 10_000
/** How long to wait, in a browser, for it to report that it opened the print dialog that was requested, in ms. */
const OPEN_MS = 3_000
/** What the person does on returning to the page: the print dialog is already closed. */
const BACK = ['pointerdown', 'keydown'] as const

interface PrintJob {
  screen: string
  records: RecordEnvelope[]
  at: Date
  /** The screen notes prints: the engine already left its entry. */
  logged: boolean
  /** How many cells failed; with no value, the sheet is still being painted. */
  broken?: number
}

/**
 * Prints records with what the engine returns (`POST …/prints`), never with what the page already had: that way what
 * is printed is what the engine noted. In an app's window the print is opened by the window (`__VILLAPPS_WINDOW__`),
 * which asks for the export permission and answers how it ended; in another browser, `window.print()`. If it was not
 * printed, the sheet is removed and the reason is said.
 */
export function usePrintRecords(): UsePrintRecords {
  const { client, appId, grants, embedded } = useEngine()
  const t = useT()
  const index = useAtomIndex()
  const say = useRef(t)
  say.current = t
  const sheetRef = useRef<HTMLDivElement>(null)
  const [job, setJob] = useState<PrintJob | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<EngineError | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const print = useCallback(
    async (screen: string, records: number[]) => {
      const entry = index.screens.get(screen)
      setError(null)
      setNotice(null)
      setJob(null)
      // Inside another app there is no print to open, and the engine does not deliver the records for that.
      if (embedded) {
        setError(new EngineError(0, 'unreachable', say.current('keeping.print.unsupported')))
        return
      }
      // The window does not print without that permission: it is said before asking for the records, which would be
      // noted for nothing.
      if (appWindow() && grants.isActionDenied(entry?.id ?? screen, 'export')) {
        setError(needsExport(say.current, entry?.id ?? screen))
        return
      }
      setBusy(true)
      try {
        const logged = screenOf(entry)?.keeping?.log?.includes('print') === true
        setJob({ screen: entry?.id ?? screen, records: await client.printRecords(appId, screen, records), at: new Date(), logged })
      } catch (e) {
        const failure = e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e))
        setError(keepingRule(failure) === 'read_log_unavailable' ? notNoted(say.current, failure.status, failure.details) : failure)
        setBusy(false)
      }
    },
    [client, appId, index, grants, embedded],
  )

  // The sheet is already on the page: once each cell has loaded its code (without that "…" would come out on paper),
  // the
  // print is opened and, when it ends, removed. If some cell failed, the sheet says so before printing.
  useEffect(() => {
    const paper = sheetRef.current
    if (!job || !paper) return
    const done = () => {
      setBusy(false)
      setJob(null)
    }
    const warn = (text: string) => setError(new EngineError(0, 'unreachable', text))
    const andLogged = (text: string) => (job.logged ? `${text} ${say.current('keeping.print.logged')}` : text)
    const fail = (key: 'keeping.print.failed' | 'keeping.print.unsupported') => {
      warn(andLogged(say.current(key)))
      done()
    }
    let left = false
    const throughWindow = async (win: VillappsWindow) => {
      try {
        const { result } = outcomeOf(await win.print(job.screen, { orientation: 'portrait' }))
        if (left) return
        if (result === 'cancelled') {
          setError(null)
          setNotice(andLogged(say.current('keeping.print.cancelled')))
          return done()
        }
        // On Windows it answers when opening the dialog, which still reads the sheet: it is removed when the person
        // returns to the page.
        setBusy(false)
        for (const event of BACK) window.addEventListener(event, done, true)
      } catch (e) {
        if (left) return
        const { rule, message } = toExportError(e)
        if (rule === 'denied') setError(needsExport(say.current, job.screen, andLogged))
        else if (rule === 'read_log_unavailable') setError(notNoted(say.current, 500, [{ rule, message }]))
        else setError(new EngineError(0, 'unreachable', andLogged(problemText(toExportError(e), say.current)), [{ rule, message: '' }]))
        done()
      }
    }
    let opened = false
    const opens = () => {
      opened = true
      clearTimeout(timer)
      setBusy(false)
    }
    document.body.classList.add(PRINTING)
    const observer = new MutationObserver(() => ready())
    let timer = setTimeout(() => fail('keeping.print.failed'), READY_MS)
    const ready = () => {
      if (paper.querySelector('[data-loading]')) return
      clearTimeout(timer)
      observer.disconnect()
      if (job.broken === undefined) {
        setJob({ ...job, broken: paper.querySelectorAll('.cell-failed').length })
        return
      }
      if (job.broken > 0) warn(say.current('keeping.print.broken', { n: job.broken }))
      const win = appWindow()
      if (win) return void throughWindow(win)
      // From here, not before: a print the person opened on their own is not this one.
      window.addEventListener('beforeprint', opens)
      window.addEventListener('afterprint', done)
      window.print()
      if (!opened) timer = setTimeout(() => fail('keeping.print.unsupported'), OPEN_MS)
    }
    observer.observe(paper, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-loading'] })
    ready()
    return () => {
      left = true
      clearTimeout(timer)
      observer.disconnect()
      window.removeEventListener('beforeprint', opens)
      window.removeEventListener('afterprint', done)
      for (const event of BACK) window.removeEventListener(event, done, true)
      document.body.classList.remove(PRINTING)
    }
  }, [job])

  return { print, sheet: job ? createPortal(<PrintSheet {...job} paper={sheetRef} />, document.body) : null, busy, error, notice }
}

type Say = ReturnType<typeof useT>

/**
 * Printing from the window asks to export that screen: it says the permission that is missing and that nothing was
 * printed.
 */
function needsExport(t: Say, screen: string, also: (text: string) => string = (text) => text): EngineError {
  return new EngineError(403, 'permission_denied', also(t('keeping.print.denied')), [{ rule: 'denied', atom: `action:${screen}.export`, message: t('export.rule.denied') }])
}

/** The log could not be written: that is why nothing was printed. */
function notNoted(t: Say, status: number, details: ErrorDetail[]): EngineError {
  return new EngineError(status, 'internal_error', t('keeping.print.unlogged'), details)
}

function PrintSheet({ screen: screenId, records, at, broken, paper }: PrintJob & { paper: RefObject<HTMLDivElement | null> }) {
  const index = useAtomIndex()
  const { text, language } = useI18n()
  const t = useT()
  const screen = screenOf(index.screens.get(screenId))
  const title = text(screen?.title) || screenId
  const when = (value: string | Date) => new Date(value).toLocaleString(language)
  return (
    <div className="print-sheet" ref={paper}>
      <p className="print-head">{t('keeping.printed', { at: when(at) })}</p>
      {broken ? <p className="print-head">{t('keeping.print.broken', { n: broken })}</p> : null}
      {records.map(({ record, denied_fields, keeping }) => (
        <article key={record.id} data-print={record.id}>
          <h1>{t('form.edit', { title, id: record.id })}</h1>
          <p>{t('form.meta', { by: actorLabel(record.updated_by, t), at: when(record.updated_at) })}</p>
          {keeping?.frozen_at ? <p>{t('keeping.frozen.since', { at: when(keeping.frozen_at) })}</p> : null}
          <dl>
            {(screen?.fields ?? [])
              .filter((f) => !denied_fields.includes(f.name))
              .map((f) => (
                <div key={f.name}>
                  <dt>{text(f.label)}</dt>
                  <dd>
                    <FieldCell field={f} value={record[f.name]} record={record} />
                  </dd>
                </div>
              ))}
          </dl>
        </article>
      ))}
    </div>
  )
}
