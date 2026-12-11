import { useEffect, useMemo, useRef, useState } from 'react'
import { EngineError, type AtomEntry, type EngineRecord } from '../../../sdk'
import { actorLabel } from '../activity/actorLabel'
import { RecordForm } from '../capture/RecordForm'
import { useAtomIndex, useChangeVersion, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { FieldCell } from '../registry'
import { canAddCorrection, correctionScreens, type CorrectionScreen } from './correctionScreens'

const PAGE_SIZE = 25
const ENGINE_COLUMNS = ['id', 'created_at', 'updated_at', 'created_by', 'updated_by']

/**
 * What corrects a frozen record, next to it: the records of each screen that points to it with a relation, the
 * oldest first, and a button to add another if whoever uses the page can create there. The frozen record does not
 * change.
 */
export function Corrections({ entry, recordId }: { entry: AtomEntry; recordId: number }) {
  const { grants } = useEngine()
  const index = useAtomIndex()
  const t = useT()
  const targets = useMemo(() => correctionScreens(index, entry, grants.isFieldDenied), [index, entry, grants])
  if (targets.length === 0) return null
  return (
    <section className="corrections" aria-label={t('keeping.corrections')}>
      <h3>{t('keeping.corrections')}</h3>
      {targets.map((target) => (
        // With the record in the key: when moving to another, neither what was read nor what was being typed stays.
        <CorrectionList key={`${target.entry.id}:${recordId}`} target={target} of={entry} recordId={recordId} alone={targets.length === 1} />
      ))}
    </section>
  )
}

function CorrectionList({ target, of, recordId, alone }: { target: CorrectionScreen; of: AtomEntry; recordId: number; alone: boolean }) {
  const { client, appId, grants } = useEngine()
  const { text, language } = useI18n()
  const t = useT()
  const { entry, screen, field } = target
  const version = useChangeVersion(screen.table)
  const [records, setRecords] = useState<EngineRecord[] | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [adding, setAdding] = useState(false)
  const [saved, setSaved] = useState<number | null>(null)
  const [refresh, setRefresh] = useState(0)
  const ticket = useRef(0)

  const read = async (after: string | null) => {
    const mine = ++ticket.current
    try {
      // Only what points to this record, by its number: what belongs to others is never fetched (nor noted as read).
      const page = await client.listRecords(appId, entry.id, {
        filter: [{ field: field.name, op: 'eq', value: recordId }],
        order: 'id',
        limit: PAGE_SIZE,
        cursor: after ?? undefined,
      })
      if (mine !== ticket.current) return
      setRecords((previous) => (after ? [...(previous ?? []), ...page.records] : page.records))
      setCursor(page.next_cursor)
      setError(null)
    } catch (e) {
      if (mine === ticket.current) setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
    }
  }

  useEffect(() => {
    void read(null)
    return () => {
      ticket.current += 1
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, appId, entry.id, field.name, recordId, version, refresh])

  const title = text(screen.title)
  const ofTitle = text((of.definition as { title?: Parameters<typeof text>[0] } | null)?.title) || of.id
  const deniedFields = grants.deniedFields(entry.id)
  const canAdd = canAddCorrection(target, grants)
  // What is shown of each: the columns of its list, without the engine's ones or the relation itself.
  const columns = (screen.list?.columns ?? [])
    .filter((c) => !ENGINE_COLUMNS.includes(c) && c !== field.name && !deniedFields.includes(c))
    .flatMap((c) => (screen.fields ?? []).filter((f) => f.name === c))

  return (
    <div className="correction-list" data-screen={entry.id}>
      {alone ? null : <h4>{title}</h4>}
      {error ? <EngineErrorNotice error={error} /> : null}
      {records === null ? (
        error ? null : <p className="muted">{t('list.loading')}</p>
      ) : records.length === 0 ? (
        <p className="muted">{t('keeping.none')}</p>
      ) : (
        <ol>
          {records.map((record) => (
            <li key={record.id} data-record={record.id}>
              <p className="muted correction-meta">
                {t('keeping.by', { id: record.id, by: actorLabel(record.created_by, t), at: new Date(record.created_at).toLocaleString(language) })}
              </p>
              <dl>
                {columns.map((f) => (
                  <div key={f.name}>
                    <dt>{text(f.label)}</dt>
                    <dd>
                      <FieldCell field={f} value={record[f.name]} record={record} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ol>
      )}
      {cursor ? (
        <button type="button" onClick={() => void read(cursor)}>
          {t('keeping.more')}
        </button>
      ) : null}
      {saved !== null ? (
        <p className="banner banner-ok" role="status">
          {t('keeping.saved', { id: saved })}
        </p>
      ) : null}
      {adding ? (
        <div className="correction-form">
          <p className="muted">{t('keeping.about', { title: ofTitle, id: recordId })}</p>
          <RecordForm
            screenId={entry.id}
            title={title}
            fields={screen.fields ?? []}
            deniedFields={deniedFields}
            preset={{ [field.name]: recordId }}
            onSaved={(record) => {
              setAdding(false)
              setSaved(record.id)
              setRefresh((n) => n + 1)
            }}
            onClose={() => setAdding(false)}
          />
        </div>
      ) : canAdd ? (
        <button
          type="button"
          className="primary"
          onClick={() => {
            setSaved(null)
            setAdding(true)
          }}
        >
          {alone ? t('keeping.add') : t('keeping.add_in', { screen: title })}
        </button>
      ) : null}
    </div>
  )
}
