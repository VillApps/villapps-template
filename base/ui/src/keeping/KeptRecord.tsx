import type { AtomEntry, EngineRecord, RecordKeeping, ScreenDefinition } from '../../../sdk'
import { useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { Corrections } from './Corrections'
import { usePrintRecords } from './usePrintRecords'
import './keeping.css'

interface Props {
  entry: AtomEntry
  screen: ScreenDefinition
  record: EngineRecord
  /** How it is kept: only if it is frozen. */
  keeping: RecordKeeping | null
}

/**
 * What the form of a screen with `keeping` carries below: print, if the screen notes it, and the corrections of a
 * frozen record.
 */
export function KeptRecord({ entry, screen, record, keeping }: Props) {
  const t = useT()
  const { print, sheet, busy, error, notice } = usePrintRecords()
  const prints = screen.keeping?.log?.includes('print') === true
  if (!prints && !keeping) return null
  return (
    <div className="kept-record">
      {prints ? (
        <button type="button" onClick={() => void print(entry.id, [record.id])} disabled={busy}>
          {t(busy ? 'keeping.printing' : 'keeping.print')}
        </button>
      ) : null}
      {error ? <EngineErrorNotice error={error} /> : null}
      {notice ? <p className="banner banner-warn" role="status">{notice}</p> : null}
      {keeping ? <Corrections entry={entry} recordId={record.id} /> : null}
      {sheet}
    </div>
  )
}
