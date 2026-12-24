import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { FileFieldType, FileValue } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import type { FieldEditorProps } from '../field-types'
import { useI18n } from '../i18n/I18n'
import { CapturePanel } from './CapturePanel'
import { FormFiles, FormFilesContext, type NewPiece, type Piece } from './formFiles'
import { FileActions, FileFacts, isImage, Player, Thumb } from './FileViews'
import { useBlobUrl } from './fileUrls'
import { badgeOf, clock, fileLimits, mediaSeconds } from './media'

/** What is shown of a file that is not saved yet: it is in the page, not in the engine. */
function NewPreview({ kind, piece }: { kind: FileFieldType; piece: NewPiece }) {
  const url = useBlobUrl(piece.content)
  const [broken, setBroken] = useState(false)
  if (url && (kind === 'video' || kind === 'audio')) return <Player kind={kind} url={url} label={piece.name} />
  if (url && !broken && isImage(piece.content)) return <img className="file-thumb" src={url} alt="" onError={() => setBroken(true)} />
  return <span className="file-thumb file-badge" aria-hidden="true">{badgeOf(piece.content.type, piece.name)}</span>
}

/**
 * The editor for the five file types: choose, take or record, upload with progress, reorder, remove and view. What is new
 * is uploaded right away and linked when the record is saved; if the form is discarded, it is cancelled. A scan is taken by the
 * phone: on the computer it is viewed, copied and removed.
 */
export function FileEditor({ kind, field, value, onChange, original, disabled, invalid, screenId, inputId, describedBy }: FieldEditorProps & { kind: FileFieldType }) {
  const { t, text } = useI18n()
  const { client, appId, info, embedded, status } = useEngine()
  const ofForm = useContext(FormFilesContext)
  const [own] = useState(() => (ofForm ? null : new FormFiles(client, appId, screenId)))
  useEffect(() => () => own?.discard(), [own])
  const form = ofForm ?? own!
  const stored = useMemo(() => (Array.isArray(original) ? (original as FileValue[]) : []), [original])
  const files = form.field(field.name, stored)
  const pieces = useSyncExternalStore(files.subscribe, files.snapshot)
  const limits = fileLimits(kind, field, status)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const [capturing, setCapturing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const entries = files.entries()
    if (JSON.stringify(entries) !== JSON.stringify(value ?? [])) onChange(entries)
    // What changes is the list of files; `value` only reflects it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces])
  useEffect(() => {
    if (disabled) setCapturing(false)
  }, [disabled])

  const many = limits.count > 1
  const live = files.live()
  const room = many ? limits.count - live : 1
  const canChange = !disabled && !embedded && screenId !== undefined && info !== null && info.capabilities.includes('files')
  const canAdd = canChange && kind !== 'scan' && room > 0
  const capture = kind === 'video' || kind === 'audio' ? kind : limits.photo ? 'photo' : null
  const names = new Set(pieces.map((p) => (p.kind === 'new' ? p.name : p.file.name)))

  const choose = async (list: File[]) => {
    setNotice(list.length > room ? t('file.too_many', { max: limits.count }) : null)
    for (const file of list.slice(0, room)) {
      let seconds: number | undefined
      try {
        seconds = kind === 'video' || kind === 'audio' ? await mediaSeconds(file, kind) : undefined
      } catch {
        // The file is gone or cannot be read.
        if (alive.current) setNotice(t('file.unreadable'))
        return
      }
      if (!alive.current) return
      files.add({ name: file.name, content: file, ...(seconds === undefined ? {} : { seconds }) }, !many)
    }
  }

  const nameOf = (p: Piece) => (p.kind === 'new' ? p.name : p.file.name)
  const button = (key: string, p: Piece, onClick: () => void, off = false) => (
    <button type="button" disabled={off} onClick={onClick} aria-label={`${t(key)} · ${nameOf(p)}`}>
      {t(key)}
    </button>
  )

  return (
    <div className="file-editor" role="group" aria-label={text(field.label)} aria-describedby={describedBy}>
      {pieces.length === 0 ? <p className="muted">{t('file.none')}</p> : null}
      {pieces.length > 0 ? (
        <ul className="file-list">
          {pieces.map((p, i) => (
            <li key={p.key} className={p.kind === 'kept' && p.removed ? 'file-item removed' : 'file-item'}>
              {p.kind === 'kept' ? <Thumb file={p.file} /> : <NewPreview kind={kind} piece={p} />}
              {p.kind === 'kept' ? <FileFacts name={p.file.name} type={p.file.type} size={p.file.size} seconds={p.file.seconds} /> : <FileFacts name={p.name} type={p.content.type} size={p.content.size} seconds={p.seconds} />}
              {p.kind === 'kept' && p.removed ? <span className="muted">{t('file.removed')}</span> : null}
              {p.kind === 'new' && p.state === 'sending' ? (
                <span className="file-progress">
                  <progress max={p.content.size} value={p.sent} aria-label={p.name} />
                  <span role="status">{t('file.sending', { percent: p.content.size === 0 ? 0 : Math.floor((p.sent / p.content.size) * 100) })}</span>
                </span>
              ) : null}
              {p.kind === 'new' && p.state === 'done' ? <span className="muted">{t('file.ready')}</span> : null}
              {p.kind === 'new' && p.problem ? (
                <div className="field-error" role="alert">
                  <p data-rule={p.problem.rule ?? undefined}>{p.problem.message}</p>
                </div>
              ) : null}
              <span className="file-actions">
                {p.kind === 'kept' && !p.removed ? <FileActions kind={kind} file={p.file} limit={limits.bytes} /> : null}
                {canChange && many && pieces.length > 1 ? (
                  <>
                    {button('file.earlier', p, () => files.move(p.key, -1), i === 0)}
                    {button('file.later', p, () => files.move(p.key, 1), i === pieces.length - 1)}
                  </>
                ) : null}
                {canChange && p.kind === 'new' && p.state === 'failed' && p.problem?.retry ? button('file.retry', p, () => files.retry(p.key)) : null}
                {!canChange ? null : p.kind === 'kept' && p.removed ? button('file.undo', p, () => files.restore(p.key), live >= limits.count) : button(p.kind === 'new' && p.state === 'sending' ? 'file.cancel' : 'file.remove', p, () => files.remove(p.key))}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {kind === 'scan' ? (
        <p className="muted">{t('scan.phone')}</p>
      ) : canChange ? (
        <>
          <div className="file-actions">
            <input
              className="file-input"
              id={inputId}
              type="file"
              accept={limits.accept || undefined}
              multiple={many}
              disabled={!canAdd}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={(e) => {
                const list = [...(e.target.files ?? [])]
                // Choosing the same file again also counts.
                e.target.value = ''
                form.waitFor(choose(list))
              }}
            />
            <label className={canAdd ? 'button' : 'button disabled'} htmlFor={inputId} aria-hidden="true">
              {t(`file.choose.${kind}`)}
            </label>
            {capture ? (
              <button type="button" disabled={!canAdd || capturing} onClick={() => setCapturing(true)}>
                {t(capture === 'photo' ? 'file.take' : `file.record.${capture}`)}
              </button>
            ) : null}
          </div>
          <p className="muted">
            {many ? `${t('file.count', { n: live, max: limits.count })} · ` : ''}
            {limits.kinds ? `${limits.kinds === 'any' ? t('file.any') : limits.kinds.join(', ')} · ` : ''}
            {t('file.limit', { mb: limits.mb })}
            {limits.seconds === null ? '' : ` · ${t('file.limit_seconds', { time: clock(limits.seconds) })}`}
          </p>
        </>
      ) : null}
      {notice ? (
        <div className="field-error" role="alert">
          <p>{notice}</p>
        </div>
      ) : null}
      {capturing && canAdd && capture ? <CapturePanel what={capture} limits={limits} room={room} taken={names} label={t(capture === 'photo' ? 'file.take' : `file.record.${capture}`)} onFile={(file) => files.add(file, !many)} onClose={() => setCapturing(false)} /> : null}
    </div>
  )
}
