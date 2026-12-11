import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { readFileBlob, type FileFieldType, type FileValue } from '../../../sdk'
import { keepFocus } from '../components/keepFocus'
import { useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { saveCopy, useFileUrl } from './fileUrls'
import { clock, sizeText, usdzFits } from './media'
import { localeOf } from './texts'

// How an already saved file looks: thumbnail, full image, player, 3D scan and copy.

const ScanModel = lazy(() => import('./ScanModel'))

/** What a file is opened with, judged by its content. */
export const isImage = (file: Pick<FileValue, 'type'>) => file.type.startsWith('image/')

/** The name of what a file without a thumbnail is: its extension. */
export function badgeOf(type: FileValue['type'] | string, name: string): string {
  const badge = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'application/pdf': 'PDF', 'video/mp4': 'MP4', 'video/quicktime': 'MOV', 'audio/mp4': 'M4A', 'model/vnd.usdz+zip': '3D' }[type]
  return badge ?? (/\.([^.]{1,4})$/.exec(name)?.[1] ?? '').toUpperCase()
}

/** The thumbnail of a saved file, or what it is. */
export function Thumb({ file }: { file: FileValue }) {
  const { url } = useFileUrl(file.thumbnail ? file.id : null, 'thumbnail')
  return url ? <img className="file-thumb" src={url} alt="" /> : <span className="file-thumb file-badge" aria-hidden="true">{badgeOf(file.type, file.name)}</span>
}

export function FileFacts({ name, size, seconds }: { name: string; size: number; seconds: number | null }) {
  const { language } = useI18n()
  return (
    <span className="file-facts">
      <bdi className="file-name">{name}</bdi>
      <bdi className="muted" dir="ltr">
        {sizeText(size, localeOf(language))}
        {seconds === null ? '' : ` · ${clock(seconds)}`}
      </bdi>
    </span>
  )
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <div className="field-error" role="alert">
      <p>{children}</p>
    </div>
  )
}

/** Save a copy of the file on this machine. */
export function SaveCopy({ file }: { file: FileValue }) {
  const t = useT()
  const { client, appId } = useEngine()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    setProblem(null)
    try {
      await saveCopy(client, appId, file)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void save()} aria-label={`${t('file.download')} · ${file.name}`}>
        {t(busy ? 'file.loading' : 'file.download')}
      </button>
      {problem ? <Problem>{problem}</Problem> : null}
    </>
  )
}

/** The full image, on top of everything (it hangs from `body`: an intermediate container neither clips nor anchors it); it closes with Escape, with the button or by tapping outside. */
export function ImageViewer({ file, onClose }: { file: FileValue; onClose: () => void }) {
  const t = useT()
  const { url, error } = useFileUrl(file.id, 'content')
  const [broken, setBroken] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => before?.focus?.()
  }, [])
  return createPortal(
    <div
      ref={box}
      className="image-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={file.name}
      tabIndex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        keepFocus(e)
        if (e.key === 'Escape') onClose()
      }}
    >
      {error ? <Problem>{error}</Problem> : broken ? <Problem>{t('file.unviewable')}</Problem> : url ? <img src={url} alt={file.name} onError={() => setBroken(true)} /> : <p role="status">{t('file.loading')}</p>}
      <button type="button" onClick={onClose}>
        {t('file.close')}
      </button>
    </div>,
    document.body,
  )
}

/** The player for a video or audio, from a URL that is already in the page. */
export function Player({ kind, url, label }: { kind: 'video' | 'audio'; url: string; label: string }) {
  const t = useT()
  const [broken, setBroken] = useState(false)
  if (broken) return <Problem>{t('file.unplayable')}</Problem>
  return kind === 'video' ? <video className="file-player" controls playsInline preload="metadata" src={url} aria-label={label} onError={() => setBroken(true)} /> : <audio className="file-player" controls preload="metadata" src={url} aria-label={label} onError={() => setBroken(true)} />
}

function StoredPlayer({ kind, file, onClose }: { kind: 'video' | 'audio'; file: FileValue; onClose: () => void }) {
  const t = useT()
  const { url, error } = useFileUrl(file.id, 'content')
  return (
    <div className="file-open">
      {error ? <Problem>{error}</Problem> : url ? <Player kind={kind} url={url} label={file.name} /> : <p role="status">{t('file.loading')}</p>}
      <button type="button" onClick={onClose}>
        {t('file.close')}
      </button>
    </div>
  )
}

/** What the viewer always opens: the field's cap is about what is uploaded, and lowering it does not hide what is already saved. */
const VIEWER_BYTES = 256 * 1_048_576

/** The 3D scan, with what it says if it cannot be opened: it stays saved and a copy can be taken. */
function ScanView({ file, limit: ofField, onClose }: { file: FileValue; limit: number; onClose: () => void }) {
  const limit = Math.max(ofField, VIEWER_BYTES)
  const t = useT()
  const { client, appId } = useEngine()
  const tooLarge = file.size > limit
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null)
  const [step, setStep] = useState<'loading' | 'building' | 'shown' | 'broken'>('loading')
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (tooLarge) return
    const reading = new AbortController()
    readFileBlob(client, appId, file.id, { signal: reading.signal })
      .then((blob) => blob.arrayBuffer())
      .then(
        (buffer) => {
          if (reading.signal.aborted) return
          if (!usdzFits(new Uint8Array(buffer), limit)) return setStep('broken')
          setBytes(buffer)
          setStep('building')
        },
        (e) => {
          if (!reading.signal.aborted) setProblem(e instanceof Error ? e.message : String(e))
        },
      )
    return () => reading.abort()
  }, [client, appId, file.id, limit, tooLarge])
  return (
    <div className="file-open">
      {tooLarge ? (
        <Problem>{t('scan.large')}</Problem>
      ) : problem ? (
        <Problem>{problem}</Problem>
      ) : step === 'broken' ? (
        <Problem>{t('scan.broken')}</Problem>
      ) : (
        <>
          {bytes ? (
            <Suspense fallback={null}>
              <ScanModel bytes={bytes} label={file.name} onShown={() => setStep('shown')} onFailed={() => setStep('broken')} />
            </Suspense>
          ) : null}
          <p className="muted" role="status">
            {t(step === 'shown' ? 'scan.help' : step === 'building' ? 'scan.building' : 'file.loading')}
          </p>
        </>
      )}
      <button type="button" onClick={onClose}>
        {t('scan.close')}
      </button>
    </div>
  )
}

/** The buttons to view a saved file and what they open. */
export function FileActions({ kind, file, limit }: { kind: FileFieldType; file: FileValue; limit: number }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const opens = kind === 'scan' ? 'scan.view' : kind === 'video' || kind === 'audio' ? 'file.play' : isImage(file) ? 'file.view' : null
  return (
    <>
      {opens && !open ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`${t(opens)} · ${file.name}`}>
          {t(opens)}
        </button>
      ) : null}
      <SaveCopy file={file} />
      {!open ? null : kind === 'scan' ? <ScanView file={file} limit={limit} onClose={close} /> : kind === 'video' || kind === 'audio' ? <StoredPlayer kind={kind} file={file} onClose={close} /> : <ImageViewer file={file} onClose={close} />}
    </>
  )
}

/** The cell for the five types: the first thumbnail, or what it is and how long it lasts, and how many there are. */
export function FilesCell({ value }: { value: unknown }) {
  const files = Array.isArray(value) ? (value as FileValue[]) : []
  const first = files[0]
  if (!first) return null
  return (
    <span className="cell-files" role="img" aria-label={files.map((f) => f.name).join(', ')} title={files.map((f) => f.name).join(', ')}>
      <Thumb file={first} />
      {first.seconds === null ? null : <bdi dir="ltr">{clock(first.seconds)}</bdi>}
      {files.length > 1 ? <bdi dir="ltr">×{files.length}</bdi> : null}
    </span>
  )
}
