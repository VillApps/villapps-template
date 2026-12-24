import type { EngineClient } from './client'
import { EngineError, retryTransient } from './errors'
import type { components } from './schema'

type S = components['schemas']

// Excel and CSV loads (`load` atoms, `app/loads/<name>/load.json`): previewing writes nothing; running is a single
// transaction and, if the target screen offers what the load would do, it waits for the person to confirm it in VillApps.

export type Load = S['Load']
export type LoadFile = S['LoadFile']
export type LoadUpload = S['LoadUpload']
export type LoadInput = S['LoadInput']
export type LoadRunInput = S['LoadRunInput']
export type LoadPreview = S['LoadPreview']
export type LoadRun = S['LoadRun']
export type LoadRunState = S['LoadRunState']
export type LoadCounts = S['LoadCounts']
export type LoadReject = S['LoadReject']
export type LoadRejectPage = S['LoadRejectPage']
export type LoadSuggestion = S['LoadSuggestion']
export type LoadSettings = S['LoadSettings']
export type LoadSettingsView = S['LoadSettingsView']
export type LoadWarning = S['LoadWarning']

/** The most that can be uploaded for a load when the engine does not say its app's own (`AppStatus.load_max_bytes`). */
export const LOAD_UPLOAD_MAX_BYTES = 268_435_456
/** How often, in ms, a run in progress is re-read (the engine reports its progress once per second). */
export const LOAD_POLL_MS = 1000

const ENDED: ReadonlySet<LoadRunState> = new Set(['done', 'failed', 'cancelled', 'expired', 'interrupted'])

/** Has it ended? One awaiting confirmation has not ended. */
export const loadRunEnded = (run: Pick<LoadRun, 'state'>): boolean => ENDED.has(run.state)

export interface LoadUploadOptions {
  /** What was sent and the total, in bytes. */
  onProgress?: (sent: number, total: number) => void
  /** On abort the upload is cut off and the promise is rejected with `AbortError`. */
  signal?: AbortSignal
}

/** How a file is sent with progress. `fetch` does not report it: in the browser it is `XMLHttpRequest`. */
export type UploadTransport = (url: string, headers: Record<string, string>, body: Blob, options: LoadUploadOptions) => Promise<Response>

export const xhrUpload: UploadTransport = (url, headers, body, { onProgress, signal }) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value)
    const abort = () => xhr.abort()
    signal?.addEventListener('abort', abort, { once: true })
    const done = () => signal?.removeEventListener('abort', abort)
    xhr.upload.onprogress = (e) => onProgress?.(e.loaded, e.lengthComputable ? e.total : body.size)
    xhr.onload = () => {
      done()
      resolve(new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status, headers: { 'Content-Type': xhr.getResponseHeader('Content-Type') ?? 'application/json' } }))
    }
    xhr.onerror = () => {
      done()
      reject(new EngineError(0, 'unreachable', 'No se pudo hablar con el motor.'))
    }
    xhr.onabort = () => {
      done()
      reject(new DOMException('aborted', 'AbortError'))
    }
    xhr.send(body)
  })

export interface WaitForLoadRunOptions {
  /** Each reading of the run. */
  onChange?: (run: LoadRun) => void
  signal?: AbortSignal
  pollMs?: number
  /** Keep going also while it awaits confirmation (by default the wait ends there). */
  throughConfirmation?: boolean
}

export interface LoadsApi {
  list(): Promise<Load[]>
  upload(load: string, file: Blob, name: string, options?: LoadUploadOptions): Promise<LoadUpload>
  deleteUpload(load: string, upload: string): Promise<void>
  preview(load: string, input?: LoadInput): Promise<LoadPreview>
  run(load: string, input?: LoadRunInput): Promise<LoadRun>
  getRun(load: string, run: number): Promise<LoadRun>
  runs(load: string, options?: { limit?: number; cursor?: string }): Promise<S['LoadRunList']>
  rejects(load: string, run: number, options?: { limit?: number; cursor?: string }): Promise<LoadRejectPage>
  settings(load: string): Promise<LoadSettingsView>
  saveSettings(load: string, settings: LoadSettings): Promise<LoadSettingsView>
  /** Reads the run until it awaits confirmation or ends. */
  wait(load: string, run: number, options?: WaitForLoadRunOptions): Promise<LoadRun>
}

const abortError = () => new DOMException('aborted', 'AbortError')

const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const stop = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })

/** The loads of an app. Confirming and cancelling a run belong to the person, on a VillApps screen. */
export function loads(client: EngineClient, app: string): LoadsApi {
  return {
    list: () => client.listLoads(app),
    upload: (load, file, name, options) => client.uploadLoadFile(app, load, file, name, options),
    deleteUpload: (load, upload) => client.deleteLoadUpload(app, load, upload),
    preview: (load, input) => client.previewLoad(app, load, input),
    run: (load, input) => client.runLoad(app, load, input),
    getRun: (load, run) => client.getLoadRun(app, load, run),
    runs: (load, options) => client.listLoadRuns(app, load, options),
    rejects: (load, run, options) => client.listLoadBadRows(app, load, run, options),
    settings: (load) => client.getLoadSettings(app, load),
    saveSettings: (load, settings) => client.setLoadSettings(app, load, settings),
    async wait(load, run, { onChange, signal, pollMs = LOAD_POLL_MS, throughConfirmation = false } = {}) {
      for (;;) {
        // A transient cut (no response or 5xx) does not drop the wait: the load keeps running in the engine.
        const now = await retryTransient(() => client.getLoadRun(app, load, run), (ms) => pause(ms, signal), pollMs * 2)
        if (signal?.aborted) throw abortError()
        onChange?.(now)
        if (loadRunEnded(now) || (now.state === 'awaiting_confirmation' && !throughConfirmation)) return now
        await pause(now.state === 'awaiting_confirmation' ? pollMs * 3 : pollMs, signal)
      }
    },
  }
}

/** The rule with which the engine rejected something about a load (`load_header_missing`, `load_run_in_progress`…), or `null`. */
export function loadRule(error: unknown): string | null {
  if (!(error instanceof EngineError)) return null
  return error.details.find((d) => typeof d.rule === 'string')?.rule ?? null
}
