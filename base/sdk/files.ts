import type { EngineClient } from './client'
import { EngineError } from './errors'
import type { components } from './schema'
import type { FileEntry, FileValue } from './types'

type S = components['schemas']

// Files of a record (`files.yaml`): upload in 1 MiB parts —with progress, retry, resume and cancel— and read
// by ranges with the session in the header (that is why a page cannot put the file's address in an `<img>`:
// it downloads it and uses an object URL, which `FileUrls` counts and releases).

/** An upload to the engine. */
export type Upload = S['Upload']
export type UploadRequest = S['UploadRequest']

/** The size of each part (the last one carries whatever remains). */
export const UPLOAD_PART_BYTES = 1_048_576
/** How much each range read of `readFileBlob` asks for. */
export const READ_RANGE_BYTES = 4 * UPLOAD_PART_BYTES

/** The content type that the engine reads from a file. */
export type FileContentType = FileValue['type']

const enc = encodeURIComponent
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const aborted = () => new DOMException('aborted', 'AbortError')
/** A failure that can pass by itself: the engine did not answer or failed internally. */
const transient = (error: unknown): boolean => error instanceof EngineError && (error.status === 0 || error.status >= 500)
const isAbort = (error: unknown): boolean => (error as { name?: string } | null)?.name === 'AbortError'

/** The rule with which the engine rejected an upload or a read (`file_too_large`, `upload_not_found`…), or `null`. */
export function fileRule(error: unknown): string | null {
  return error instanceof EngineError ? (error.details[0]?.rule ?? null) : null
}

/** The files that a record already has, as they are written when saving it. */
export const keepFiles = (files: FileValue[]): FileEntry[] => files.map((f) => ({ file: f.id }))
/** A closed upload, as it is written when saving the record. */
export const uploadEntry = (upload: Pick<Upload, 'id'>): FileEntry => ({ upload: upload.id })

// — the upload, step by step —

export async function createUpload(client: EngineClient, app: string, request: UploadRequest): Promise<Upload> {
  return (await client.request('POST', `/v1/apps/${enc(app)}/uploads`, { body: request })).json() as Promise<Upload>
}

export async function getUpload(client: EngineClient, app: string, upload: string): Promise<Upload> {
  return (await client.request('GET', `/v1/apps/${enc(app)}/uploads/${enc(upload)}`)).json() as Promise<Upload>
}

/** Cancels an upload that no record has: the engine throws away its bytes. */
export async function cancelUpload(client: EngineClient, app: string, upload: string): Promise<void> {
  await client.request('DELETE', `/v1/apps/${enc(app)}/uploads/${enc(upload)}`)
}

/** Sends a part (from 1). Sending the same one again, with the same bytes, changes nothing. */
export async function putUploadPart(client: EngineClient, app: string, upload: string, part: number, bytes: Uint8Array, signal?: AbortSignal): Promise<void> {
  await client.request('PUT', `/v1/apps/${enc(app)}/uploads/${enc(upload)}/parts/${part}`, { body: bytes, headers: { 'Content-Type': 'application/octet-stream' }, signal })
}

/** Closes the upload: the engine reads the content type and applies the field's limits. `seconds`: the duration of a video or audio. */
export async function closeUpload(client: EngineClient, app: string, upload: string, seconds?: number): Promise<Upload> {
  const body = seconds === undefined ? {} : { seconds }
  return (await client.request('POST', `/v1/apps/${enc(app)}/uploads/${enc(upload)}/close`, { body })).json() as Promise<Upload>
}

export interface UploadSource {
  /** The screen and the field it is for. */
  screen: string
  field: string
  name: string
  content: Blob
  /** The duration of a video or audio. */
  seconds?: number
}

export interface UploadProgress {
  /** Bytes that the engine already has. */
  sent: number
  total: number
}

export interface UploadOptions {
  onProgress?: (progress: UploadProgress) => void
  /** How many times each request that fails by itself is retried (engine not answering, 5xx). Three. */
  retries?: number
  /** The wait before the first retry, in ms; it doubles with each one. */
  retryMs?: number
}

export type UploadPhase = 'idle' | 'sending' | 'failed' | 'done' | 'cancelled'

/**
 * A resumable upload: `start()` sends the missing parts and closes it; if it fails, another `start()` asks
 * which ones arrived and continues from there. `cancel()` stops it and tells the engine to throw it away. The file is ready to be
 * named when saving the record (`uploadEntry`).
 */
export class FileUpload {
  phase: UploadPhase = 'idle'
  /** The upload in the engine, as soon as there is one. */
  id: string | null = null
  private controller: AbortController | null = null
  private running: Promise<Upload> | null = null
  private closed: Upload | null = null

  constructor(
    private client: EngineClient,
    private app: string,
    readonly source: UploadSource,
    private options: UploadOptions = {},
  ) {}

  /** Uploads whatever is missing and closes. Calling it while it runs returns the same promise; once finished, the same upload. */
  start(): Promise<Upload> {
    if (this.phase === 'cancelled') return Promise.reject(aborted())
    if (this.closed) return Promise.resolve(this.closed)
    this.running ??= this.run().finally(() => {
      this.running = null
    })
    return this.running
  }

  /** Stops the upload and throws it away in the engine. The promise of `start()` is rejected with `AbortError`. */
  async cancel(): Promise<void> {
    if (this.phase === 'cancelled') return
    this.phase = 'cancelled'
    this.controller?.abort()
    // A `POST` in flight may have created the upload: it is awaited to learn its id and throw it away.
    await this.running?.catch(() => {})
    const id = this.id
    this.id = null
    this.closed = null
    if (!id) return
    try {
      await cancelUpload(this.client, this.app, id)
    } catch (error) {
      if (fileRule(error) !== 'upload_not_found') throw error
    }
  }

  private isCancelled(): boolean {
    return this.phase === 'cancelled'
  }

  private check(): void {
    if (this.isCancelled()) throw aborted()
  }

  private async attempt<T>(call: () => Promise<T>): Promise<T> {
    const retries = this.options.retries ?? 3
    for (let n = 0; ; n++) {
      this.check()
      try {
        return await call()
      } catch (error) {
        if (this.isCancelled()) throw aborted()
        if (n >= retries || !transient(error)) throw error
        await pause((this.options.retryMs ?? 500) * 2 ** n)
      }
    }
  }

  private async open(): Promise<Upload> {
    const { screen, field, name, content } = this.source
    if (this.id) {
      const id = this.id
      try {
        return await this.attempt(() => getUpload(this.client, this.app, id))
      } catch (error) {
        // The engine already threw it away (it expired): another one is started.
        if (fileRule(error) !== 'upload_not_found') throw error
        this.id = null
      }
    }
    const upload = await this.attempt(() => createUpload(this.client, this.app, { screen, field, name, size: content.size }))
    this.id = upload.id
    return upload
  }

  private async run(): Promise<Upload> {
    this.phase = 'sending'
    this.controller = new AbortController()
    const { signal } = this.controller
    try {
      let upload = await this.open()
      // The ones missing at close (a part the engine did not manage to save) are sent again, one round only.
      for (let round = 0; upload.state === 'open'; round++) {
        await this.sendMissing(upload, signal)
        try {
          const { id } = upload
          upload = await this.attempt(() => closeUpload(this.client, this.app, id, this.source.seconds))
        } catch (error) {
          if (fileRule(error) !== 'upload_incomplete' || round > 0) throw error
          const { id } = upload
          upload = await this.attempt(() => getUpload(this.client, this.app, id))
        }
      }
      this.check()
      this.phase = 'done'
      this.closed = upload
      return upload
    } catch (error) {
      if (this.isCancelled() || isAbort(error)) throw aborted()
      this.phase = 'failed'
      // The engine no longer has it or it is not usable to continue: the next attempt starts another.
      const rule = fileRule(error)
      if (rule === 'upload_part_changed' || rule === 'upload_not_found') this.id = null
      if (error instanceof EngineError && error.status === 422) this.id = null
      throw error
    }
  }

  private async sendMissing(upload: Upload, signal: AbortSignal): Promise<void> {
    const { content } = this.source
    const bytesOf = (part: number) => Math.min(upload.part_size, content.size - (part - 1) * upload.part_size)
    let sent = content.size - upload.missing.reduce((sum, part) => sum + bytesOf(part), 0)
    const report = () => this.options.onProgress?.({ sent, total: content.size })
    report()
    for (const part of upload.missing) {
      this.check()
      const from = (part - 1) * upload.part_size
      const bytes = new Uint8Array(await content.slice(from, from + bytesOf(part)).arrayBuffer())
      await this.attempt(() => putUploadPart(this.client, this.app, upload.id, part, bytes, signal))
      sent += bytes.length
      report()
    }
  }
}

// — reading —

export interface ReadFileOptions {
  /** A range of bytes, both inclusive; without `to`, until the end. */
  range?: { from: number; to?: number }
  /** The `ETag` read earlier: if the content is now different, the engine answers the whole file. */
  ifRange?: string
  signal?: AbortSignal
}

export interface FilePart {
  bytes: Uint8Array<ArrayBuffer>
  type: string
  etag: string | null
  /** The size of the whole file. */
  total: number
  /** `true` if only the requested range was answered. */
  partial: boolean
}

/** The content of a file, whole or a range. A range outside the file is `EngineError` 416. */
export async function readFile(client: EngineClient, app: string, file: string, options: ReadFileOptions = {}): Promise<FilePart> {
  const headers: Record<string, string> = {}
  if (options.range) headers.Range = `bytes=${options.range.from}-${options.range.to ?? ''}`
  if (options.range && options.ifRange) headers['If-Range'] = options.ifRange
  const response = await client.request('GET', `/v1/apps/${enc(app)}/files/${enc(file)}`, { headers, signal: options.signal, accept: [416] })
  if (response.status === 416) throw new EngineError(416, 'bad_request', `El rango ${headers.Range ?? ''} está fuera del archivo.`)
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = new Uint8Array(await response.arrayBuffer())
  } catch (error) {
    if (isAbort(error)) throw error
    throw new EngineError(0, 'unreachable', 'El archivo se cortó a la mitad.')
  }
  const partial = response.status === 206
  const total = partial ? Number(/\/(\d+)$/.exec(response.headers.get('Content-Range') ?? '')?.[1] ?? NaN) : bytes.length
  if (!Number.isFinite(total)) throw new EngineError(response.status, 'unexpected_response', 'El motor contestó un rango sin decir el tamaño del archivo.')
  return { bytes, type: response.headers.get('Content-Type') ?? 'application/octet-stream', etag: response.headers.get('ETag'), total, partial }
}

/** The thumbnail (JPEG) of a file with `thumbnail`. */
export async function readFileThumbnail(client: EngineClient, app: string, file: string, signal?: AbortSignal): Promise<Blob> {
  const response = await client.request('GET', `/v1/apps/${enc(app)}/files/${enc(file)}/thumbnail`, { signal })
  return new Blob([await response.arrayBuffer()], { type: response.headers.get('Content-Type') ?? 'image/jpeg' })
}

export interface ReadBlobOptions {
  onProgress?: (progress: { received: number; total: number }) => void
  signal?: AbortSignal
  retries?: number
  retryMs?: number
  /** How much each range asks for. */
  rangeBytes?: number
}

/** The whole file, read by ranges: a cut repeats only the range that failed. */
export async function readFileBlob(client: EngineClient, app: string, file: string, options: ReadBlobOptions = {}): Promise<Blob> {
  const step = options.rangeBytes ?? READ_RANGE_BYTES
  const retries = options.retries ?? 3
  let parts: Uint8Array<ArrayBuffer>[] = []
  let received = 0
  let total = Infinity
  let etag: string | null = null
  let type = 'application/octet-stream'
  for (let failures = 0; received < total; ) {
    let part: FilePart
    try {
      part = await readFile(client, app, file, { range: { from: received, to: received + step - 1 }, ifRange: etag ?? undefined, signal: options.signal })
    } catch (error) {
      if (isAbort(error) || !transient(error) || failures >= retries) throw error
      await pause((options.retryMs ?? 500) * 2 ** failures)
      if (options.signal?.aborted) throw aborted()
      failures += 1
      continue
    }
    failures = 0
    // The whole file was answered (the content was already different): what was gathered is useless.
    if (!part.partial) {
      parts = []
      received = 0
    } else if (part.bytes.length === 0) {
      throw new EngineError(206, 'unexpected_response', 'El motor contestó un rango vacío.')
    }
    parts.push(part.bytes)
    received += part.bytes.length
    total = part.total
    etag = part.etag
    type = part.type
    options.onProgress?.({ received, total })
  }
  return new Blob(parts, { type })
}

// — object URLs —

/**
 * The object URLs of the files being viewed: each caller that asks for one releases it with `release`, and the last one to release it
 * frees it. Asking for the same one twice downloads the file only once.
 */
export class FileUrls {
  private entries = new Map<string, { url: Promise<string>; uses: number; controller: AbortController }>()

  constructor(
    private client: EngineClient,
    private app: string,
  ) {}

  /** The URL of the thumbnail or of the content of a file, and how to release it. */
  acquire(file: string, what: 'thumbnail' | 'content' = 'content'): { url: Promise<string>; release: () => void } {
    const key = `${what}:${file}`
    let entry = this.entries.get(key)
    if (!entry) {
      const controller = new AbortController()
      const blob = what === 'thumbnail' ? readFileThumbnail(this.client, this.app, file, controller.signal) : readFileBlob(this.client, this.app, file, { signal: controller.signal })
      const url = blob.then((b) => {
        if (controller.signal.aborted) throw aborted()
        return URL.createObjectURL(b)
      })
      const created = { url, uses: 0, controller }
      // A failure is not kept: the next one to ask for it tries again.
      url.catch(() => {
        if (this.entries.get(key) === created) this.entries.delete(key)
      })
      entry = created
      this.entries.set(key, entry)
    }
    const held = entry
    held.uses += 1
    let released = false
    const release = () => {
      if (released) return
      released = true
      held.uses -= 1
      if (held.uses > 0) return
      if (this.entries.get(key) === held) this.entries.delete(key)
      held.controller.abort()
      void held.url.then((u) => URL.revokeObjectURL(u)).catch(() => {})
    }
    return { url: held.url, release }
  }
}
