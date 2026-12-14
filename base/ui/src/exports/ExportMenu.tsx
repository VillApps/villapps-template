import { useEffect, useId, useRef, useState } from 'react'
import { toExportError, type ExportError, type ExportOutcome } from '../../../sdk'
import { Icon } from '../components/Icon'
import { useBusyWhen } from '../ai-person/AiPerson'
import { useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'

export interface ExportChoice {
  key: string
  label: string
  run: () => Promise<ExportOutcome>
  disabled?: boolean
  /** Why it cannot be done, or something worth knowing. */
  note?: string
}

/** The rules stated with their own text: the window's and the page's. The engine's carry their own message. */
const NAMED = new Set([
  'background', 'cancelled', 'denied', 'engine_unreachable', 'export_busy', 'export_excel_characters', 'export_excel_columns', 'export_excel_rows', 'export_timeout', 'export_too_large', 'file_not_written',
  'image_failed', 'images_remote', 'no_answer', 'no_window', 'pdf_failed', 'print_failed', 'save_dialog_failed', 'window_busy',
])

/** What did not come out, in words: what the engine or the window said or, failing that, the text of its rule. */
export function problemText(error: ExportError, t: ReturnType<typeof useT>): string {
  return error.message || (NAMED.has(error.rule) ? t(`export.rule.${error.rule}`) : t('export.failed'))
}

/** What did not come out, with its name. */
export function ExportProblem({ error }: { error: ExportError }) {
  const t = useT()
  if (error.engine) return <EngineErrorNotice error={error.engine} />
  return (
    <div className="banner banner-error" role="alert" data-rule={error.rule}>
      <strong>{problemText(error, t)}</strong> <code className="rule">{error.rule}</code>
    </div>
  )
}

/** What came out: the file and how many rows it holds (also when zero). */
export function ExportDone({ outcome }: { outcome: ExportOutcome }) {
  return <div role="status"><DoneText outcome={outcome} /></div>
}

function DoneText({ outcome }: { outcome: ExportOutcome }) {
  const t = useT()
  if (outcome.result === 'cancelled') return <p className="banner banner-warn">{t('export.rule.cancelled')}</p>
  const file = outcome.file ?? ''
  const text = outcome.rows === null ? t(file ? 'export.done.file' : 'export.done.sent', { file }) : outcome.rows === 0 ? t('export.done.zero', { file }) : t('export.done.rows', { file, n: outcome.rows })
  return <p className="banner banner-ok" data-rows={outcome.rows ?? undefined}>{text}</p>
}

/** A button that opens what can be exported; when done it says what came out or why not. */
export function ExportMenu({ label, choices, small }: { label: string; choices: ExportChoice[]; small?: boolean }) {
  const t = useT()
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const alive = useRef(true)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<ExportOutcome | null>(null)
  const [error, setError] = useState<ExportError | null>(null)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  // While a file is being exported (or its save dialog is open) the person stays where they are.
  useBusyWhen(busy !== null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [open])
  const run = async (choice: ExportChoice) => {
    setOpen(false)
    button.current?.focus()
    setBusy(choice.key)
    setDone(null)
    setError(null)
    try {
      const outcome = await choice.run()
      if (alive.current) setDone(outcome)
    } catch (e) {
      if (alive.current) setError(toExportError(e))
    } finally {
      if (alive.current) setBusy(null)
    }
  }
  if (choices.length === 0) return null
  return (
    <div className={small ? 'export-menu small' : 'export-menu'} data-base-piece ref={root} onKeyDown={(e) => {
      if (e.key === 'Escape' && open) {
        e.stopPropagation()
        setOpen(false)
        button.current?.focus()
      }
    }}>
      {/* Busy does not turn off (`disabled` would take the focus from a keyboard user): it says it is busy and does not open. */}
      <button ref={button} type="button" aria-expanded={open} aria-controls={id} aria-disabled={busy !== null ? true : undefined} onClick={() => busy === null && setOpen((o) => !o)}>
        <Icon name="export" /> {busy ? t('export.working') : label}
      </button>
      {open ? (
        <div className="export-choices" id={id} role="group" aria-label={label}>
          {choices.map((c) => (
            <div key={c.key}>
              <button type="button" disabled={c.disabled} aria-describedby={c.note ? `${id}-${c.key}` : undefined} onClick={() => void run(c)}>{c.label}</button>
              {c.note ? <p className="muted" id={`${id}-${c.key}`}>{c.note}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
      {/* Always present: a screen reader only announces what changes in a region that was already there. */}
      <div role="status">{done ? <DoneText outcome={done} /> : null}</div>
      {error ? <ExportProblem error={error} /> : null}
    </div>
  )
}
