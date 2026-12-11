import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/I18n'
import { acceptedBrand, AUDIO_BITS, captureName, captureProblem, clock, fitPhoto, nearSizeLimit, recordingFormat, recordingSeconds, VIDEO_BITS, type CaptureProblem, type FileLimits } from './media'
import { Player } from './FileViews'
import { useBlobUrl } from './fileUrls'
import type { NewFile } from './formFiles'

type Device = 'camera' | 'microphone'
type Phase = { step: 'opening' } | { step: 'problem'; text: string } | { step: 'ready' } | { step: 'recording' } | { step: 'recorded'; file: NewFile }

// The chosen camera and microphone, while the page is open.
const chosen: Partial<Record<Device, string>> = {}

const JPEG_QUALITY = 0.5

const stop = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop())

/** Requests the track; if the chosen device is no longer there, the machine's default one. */
async function open(device: Device, want: MediaTrackConstraints): Promise<MediaStream> {
  const ask = (id?: string) => {
    const track = id ? { ...want, deviceId: { exact: id } } : want
    return navigator.mediaDevices.getUserMedia(device === 'camera' ? { video: track } : { audio: track })
  }
  const id = chosen[device]
  if (!id) return ask()
  try {
    return await ask(id)
  } catch (error) {
    if ((error as { name?: string }).name !== 'OverconstrainedError') throw error
    delete chosen[device]
    return ask()
  }
}

/** The camera's current frame, as a JPEG that fits in `bytes`. */
async function shot(video: HTMLVideoElement, bytes: number): Promise<Blob | null> {
  const { videoWidth: width, videoHeight: height } = video
  if (!width || !height) return null
  // The frame is taken right away; only encoding it waits.
  const frame = document.createElement('canvas')
  frame.width = width
  frame.height = height
  frame.getContext('2d')!.drawImage(video, 0, 0, width, height)
  return fitPhoto(
    (w, h) => {
      let canvas = frame
      if (w !== width || h !== height) {
        canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d')!.drawImage(frame, 0, 0, w, h)
      }
      return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    },
    width,
    height,
    bytes,
  )
}

/**
 * This machine's camera or microphone, opened because the person pressed its button: a photo with its preview, or video and
 * audio with their elapsed time. They are switched off on close. What was captured enters the field as a chosen file.
 */
export function CapturePanel({ what, limits, room, taken, label, onFile, onClose }: {
  what: 'photo' | 'video' | 'audio'
  limits: FileLimits
  /** How many files still fit (one photo after another until they are full). */
  room: number
  /** The names already in the field. */
  taken: ReadonlySet<string>
  label: string
  onFile: (file: NewFile) => void
  onClose: () => void
}) {
  const t = useT()
  const main: Device = what === 'audio' ? 'microphone' : 'camera'
  const [phase, setPhase] = useState<Phase>({ step: 'opening' })
  const [muted, setMuted] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [framed, setFramed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const turn = useRef(0)
  const longest = recordingSeconds(what === 'audio' ? 'audio' : 'video', limits)
  const shown = useBlobUrl(phase.step === 'recorded' ? phase.file.content : null)

  const off = () => {
    turn.current += 1
    const r = recorder.current
    recorder.current = null
    if (r && r.state !== 'inactive') r.stop()
    stop(stream.current)
    stream.current = null
  }

  const formatFor = (sound: boolean) => (what === 'photo' || typeof MediaRecorder === 'undefined' ? null : recordingFormat(what, sound, (mime) => MediaRecorder.isTypeSupported(mime)))

  const start = async () => {
    off()
    const mine = turn.current
    setPhase({ step: 'opening' })
    setProblem(null)
    setMuted(false)
    setFramed(false)
    const fail = (device: Device, reason: CaptureProblem) => setPhase({ step: 'problem', text: t(`capture.${reason}.${device}`) })
    // Before switching anything on: if there is nothing to record a format the engine accepts, it says so and choosing a file is what remains.
    if (what !== 'photo' && !formatFor(false)) return setPhase({ step: 'problem', text: t(`capture.no_format.${what}`) })
    if (!navigator.mediaDevices?.getUserMedia) return fail(main, 'none')
    const tracks: MediaStreamTrack[] = []
    const drop = () => tracks.forEach((track) => track.stop())
    try {
      const size = what === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } : { width: { ideal: 1920 }, height: { ideal: 1280 } }
      tracks.push(...(await open(main, main === 'camera' ? size : { channelCount: 1 })).getTracks())
    } catch (error) {
      if (mine === turn.current) fail(main, captureProblem(error))
      return
    }
    let silent = false
    if (what === 'video') {
      try {
        tracks.push(...(await open('microphone', { channelCount: 1 })).getTracks())
      } catch {
        // Without a microphone the video is recorded silent, and that is said.
        silent = true
      }
    }
    if (mine !== turn.current) return drop()
    stream.current = new MediaStream(tracks)
    setMuted(silent)
    setPhase({ step: 'ready' })
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      if (mine === turn.current) setDevices(list.filter((d) => d.deviceId !== ''))
    } catch {
      // Without a list, switching device is not offered; what is open continues.
    }
  }

  useEffect(() => {
    if (video.current && stream.current && video.current.srcObject !== stream.current) video.current.srcObject = stream.current
  }, [phase])
  useEffect(() => {
    void start()
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const takePhoto = async () => {
    setBusy(true)
    setProblem(null)
    const mine = turn.current
    const blob = await shot(video.current!, limits.bytes)
    if (mine !== turn.current) return
    setBusy(false)
    if (!blob) return setProblem(t('capture.failed.camera'))
    onFile({ name: captureName('photo', new Date(), taken), content: blob })
    if (room <= 1) onClose()
  }

  const record = () => {
    const live = stream.current!
    const kind = what === 'audio' ? 'audio' : 'video'
    const format = formatFor(live.getAudioTracks().length > 0)
    if (!format) return setPhase({ step: 'problem', text: t(`capture.no_format.${kind}`) })
    const mine = turn.current
    const chunks: Blob[] = []
    let bytes = 0
    let last: { at: number; bytes: number } | null = null
    let from = performance.now()
    let timer: ReturnType<typeof setInterval> | undefined
    const r = new MediaRecorder(live, { mimeType: format, audioBitsPerSecond: AUDIO_BITS, ...(kind === 'video' ? { videoBitsPerSecond: VIDEO_BITS } : {}) })
    const halt = () => {
      clearInterval(timer)
      if (r.state !== 'inactive') r.stop()
    }
    const elapsed = () => (performance.now() - from) / 1000
    let lasted = 0
    r.onstart = () => {
      // The clock starts when the encoder starts, not when it is requested.
      from = performance.now()
      timer = setInterval(() => {
        setSeconds(elapsed())
        if (elapsed() >= longest || nearSizeLimit(elapsed(), last, limits.bytes)) halt()
      }, 200)
    }
    r.ondataavailable = (e) => {
      if (e.data.size === 0) return
      chunks.push(e.data)
      bytes += e.data.size
      last = { at: elapsed(), bytes }
      lasted = elapsed()
    }
    r.onerror = () => {
      clearInterval(timer)
      if (mine !== turn.current) return
      off()
      setPhase({ step: 'problem', text: t(`capture.failed.${main}`) })
    }
    r.onstop = async () => {
      clearInterval(timer)
      if (mine !== turn.current) return
      const total = Math.max(lasted, 0)
      stop(stream.current)
      stream.current = null
      const content = await acceptedBrand(new Blob(chunks, { type: format.split(';')[0] }))
      if (mine !== turn.current) return
      if (content.size === 0) return setPhase({ step: 'problem', text: t(`capture.failed.${main}`) })
      // It stopped at the cap: whatever goes beyond it is clock lag.
      setPhase({ step: 'recorded', file: { name: captureName(kind, new Date(), taken), content, seconds: Math.min(total, longest) } })
    }
    recorder.current = r
    setSeconds(0)
    setProblem(null)
    setPhase({ step: 'recording' })
    r.start(1000)
  }

  const halt = () => {
    const r = recorder.current
    if (r && r.state !== 'inactive') r.stop()
  }

  const use = (file: NewFile) => {
    onFile(file)
    onClose()
  }

  const choice = (device: Device) => {
    const list = devices.filter((d) => d.kind === (device === 'camera' ? 'videoinput' : 'audioinput'))
    if (list.length < 2) return null
    const track = stream.current?.getTracks().find((x) => x.kind === (device === 'camera' ? 'video' : 'audio'))
    if (!track) return null
    return (
      <label className="capture-device">
        {t(`capture.${device}`)}
        <select
          className="control"
          value={track.getSettings().deviceId ?? ''}
          disabled={phase.step !== 'ready'}
          onChange={(e) => {
            chosen[device] = e.target.value
            void start()
          }}
        >
          {list.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `${t(`capture.${device}`)} ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
    )
  }

  const live = phase.step === 'ready' || phase.step === 'recording'
  return (
    <div
      className="capture-panel"
      role="group"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onClose()
      }}
    >
      {what !== 'audio' && phase.step !== 'problem' && phase.step !== 'recorded' ? <video ref={video} className="capture-preview" autoPlay muted playsInline aria-label={t('capture.camera')} onLoadedData={() => setFramed(true)} /> : null}
      {phase.step === 'opening' ? <p role="status">{t(`capture.opening.${main}`)}</p> : null}
      {phase.step === 'problem' ? (
        <div className="field-error" role="alert">
          <p>{phase.text}</p>
        </div>
      ) : null}
      {muted && live ? <p role="status">{t('capture.muted')}</p> : null}
      {phase.step === 'recording' ? (
        <p className="capture-time">
          <span role="status">{t('capture.recording')}</span>{' '}
          <bdi dir="ltr">
            {clock(Math.floor(seconds))} / {clock(longest)}
          </bdi>
        </p>
      ) : null}
      {phase.step === 'recorded' && shown ? <Player kind={what === 'audio' ? 'audio' : 'video'} url={shown} label={phase.file.name} /> : null}
      {problem ? (
        <div className="field-error" role="alert">
          <p>{problem}</p>
        </div>
      ) : null}
      {live ? (
        <>
          {choice('camera')}
          {choice('microphone')}
        </>
      ) : null}
      <div className="file-actions">
        {phase.step === 'ready' && what === 'photo' ? (
          <button type="button" className="primary" disabled={busy || !framed} onClick={() => void takePhoto()}>
            {t('capture.shutter')}
          </button>
        ) : null}
        {phase.step === 'ready' && what !== 'photo' ? (
          <button type="button" className="primary" disabled={what === 'video' && !framed} onClick={record}>
            {t('capture.start')}
          </button>
        ) : null}
        {phase.step === 'recording' ? (
          <button type="button" className="danger" onClick={halt}>
            {t('capture.stop')}
          </button>
        ) : null}
        {phase.step === 'recorded' ? (
          <>
            <button type="button" className="primary" onClick={() => use(phase.file)}>
              {t('capture.use')}
            </button>
            <button type="button" onClick={() => void start()}>
              {t('capture.again')}
            </button>
          </>
        ) : null}
        <button type="button" onClick={onClose}>
          {t('file.close')}
        </button>
      </div>
    </div>
  )
}
