import type { DeviceLocation, DeviceState, ErrorCode, FieldRule, FileContentType, FileEntry, FileFieldType, FileValue, Upload, UploadRequest } from '../sdk'

// The files and devices of the fake engine (`files.yaml`, `devices.yaml`): enough to exercise the interface.

type Json = Record<string, unknown>
export type FakeError = (status: number, code: ErrorCode, message: string, details?: Json[]) => Response
export type FakeJson = (status: number, body: unknown) => Response

const PART = 1_048_576
const MIB = 1_048_576

const TYPES: Record<FileFieldType, { max: number; count: number; seconds: number | null; content: FileContentType[] }> = {
  file: { max: 10, count: 1, seconds: null, content: ['image/jpeg', 'image/png', 'application/pdf'] },
  photo: { max: 10, count: 10, seconds: null, content: ['image/jpeg', 'image/png'] },
  video: { max: 25, count: 1, seconds: 60, content: ['video/mp4', 'video/quicktime'] },
  audio: { max: 10, count: 1, seconds: 600, content: ['audio/mp4'] },
  scan: { max: 50, count: 1, seconds: null, content: ['model/vnd.usdz+zip'] },
}

const OFFICE = 'application/vnd.openxmlformats-officedocument.'
const TEXTS: Record<string, string> = { csv: 'text/csv', txt: 'text/plain', json: 'application/json', xml: 'application/xml' }

/** What a `file` field that declares `accept` reads, as the engine does: the content and, for a text, how its name ends. `null`: not declared. */
function declaredType(bytes: Uint8Array, name: string, accept: readonly string[]): string | null {
  const known = contentType(bytes)
  const all = new TextDecoder().decode(bytes)
  const ending = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? ''
  const [kind, type] =
    known === 'image/jpeg' ? ['jpeg', known]
    : known === 'image/png' ? ['png', known]
    : known === 'application/pdf' ? ['pdf', known]
    : all.startsWith('PK') ? (all.includes('xl/workbook') ? ['xlsx', `${OFFICE}spreadsheetml.sheet`] : ['zip', 'application/zip'])
    : known === null && !bytes.includes(0) ? [ending in TEXTS ? ending : 'txt', TEXTS[ending] ?? 'application/octet-stream']
    : ['', 'application/octet-stream']
  const wider = kind === 'xlsx' ? 'zip' : kind in TEXTS ? 'txt' : 'any'
  return [kind, wider, 'any'].some((k) => accept.includes(k)) ? type : null
}

/** The content type by its signature, as the engine reads it. */
function contentType(bytes: Uint8Array): FileContentType | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && text(1, 4) === 'PNG') return 'image/png'
  if (text(0, 5) === '%PDF-') return 'application/pdf'
  if (text(4, 8) === 'ftyp') return text(8, 12) === 'M4A ' ? 'audio/mp4' : text(8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4'
  if (text(0, 2) === 'PK') return 'model/vnd.usdz+zip'
  return null
}

interface Held {
  upload: Upload
  parts: Map<number, Uint8Array>
  field: FieldRule
}

export interface FakeRequest {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
  headers: Headers
}

/** The uploads and files of the fake engine. */
export class FakeFiles {
  private held = new Map<string, Held>()
  private count = 0
  /** How many parts (`PUT`) answer `500` before accepting: to test the retry. */
  failParts = 0
  /** With `true`, creating another upload answers `uploads_pending_limit`. */
  full = false
  /** The parts that arrived, in order, with the id of their upload. */
  received: Array<{ upload: string; part: number; bytes: number }> = []
  /** The uploads that were cancelled. */
  cancelled: string[] = []
  /** The ids that the engine already dropped (they expired): they answer `upload_not_found`. */
  drop(id: string): void {
    this.held.delete(id)
  }

  constructor(
    private error: FakeError,
    private json: FakeJson,
    private fieldOf: (screen: string, field: string) => FieldRule | null,
  ) {}

  /** The upload the engine holds, as it answers it. */
  upload(id: string): Upload | null {
    return this.held.get(id)?.upload ?? null
  }

  private id(): string {
    return `00000000-0000-4000-8000-${String(++this.count).padStart(12, '0')}`
  }

  private gone(what: 'upload' | 'file'): Response {
    return this.error(404, 'not_found', `There is no such ${what}.`, [{ rule: `${what}_not_found`, message: `There is no such ${what}.` }])
  }

  private refuse(status: number, code: ErrorCode, rule: string, message: string, field?: string): Response {
    return this.error(status, code, message, [{ rule, message, ...(field ? { field } : {}) }])
  }

  route(request: FakeRequest, rest: string): Response | null {
    const { method } = request
    if (method === 'POST' && rest === 'uploads') return this.create(request.body as UploadRequest)
    const m = /^uploads\/([^/]+)(?:\/(close|parts\/(\d+)))?$/.exec(rest)
    if (m) {
      const held = this.held.get(m[1]!)
      if (!held) return this.gone('upload')
      if (m[3] && method === 'PUT') return this.part(held, Number(m[3]), request.body as Uint8Array)
      if (m[2] === 'close' && method === 'POST') return this.close(held, request.body as { seconds?: number })
      if (!m[2] && method === 'GET') return this.json(200, held.upload)
      if (!m[2] && method === 'DELETE') {
        if (held.upload.state === 'linked') return this.refuse(409, 'conflict', 'upload_closed', 'A record holds this file.')
        this.held.delete(held.upload.id)
        this.cancelled.push(held.upload.id)
        return new Response(null, { status: 204 })
      }
    }
    const f = /^files\/([^/]+)(\/thumbnail)?$/.exec(rest)
    if (method === 'GET' && f) {
      const held = this.held.get(f[1]!)
      if (!held || held.upload.state !== 'linked') return this.gone('file')
      return f[2] ? this.thumbnail(held) : this.read(held, request)
    }
    return null
  }

  private create(body: UploadRequest): Response {
    const field = this.fieldOf(body.screen, body.field)
    if (!field) return this.error(404, 'not_found', `Unknown field ${body.screen}.${body.field}.`)
    const kind = TYPES[field.type as FileFieldType]
    if (!kind) return this.refuse(400, 'bad_request', 'attachment_not_file_field', `${body.field} is not a file field.`)
    if (this.full) return this.refuse(409, 'conflict', 'uploads_pending_limit', 'Too many uploads wait to be saved.')
    const cap = field.max_mb ?? kind.max
    if (body.size > cap * MIB) return this.refuse(422, 'validation_failed', 'file_too_large', `${body.field} takes files of at most ${cap} MiB.`, body.field)
    const parts = Math.ceil(body.size / PART)
    const upload: Upload = {
      id: this.id(), screen: body.screen, field: body.field, name: body.name, size: body.size, part_size: PART, parts,
      missing: Array.from({ length: parts }, (_, i) => i + 1), state: 'open', type: null, seconds: null,
      created_at: '2026-11-28T10:00:00Z', expires_at: '2026-11-29T10:00:00Z',
    }
    this.held.set(upload.id, { upload, parts: new Map(), field })
    return this.json(201, upload)
  }

  private part(held: Held, n: number, bytes: Uint8Array): Response {
    const { upload } = held
    if (this.failParts > 0) {
      this.failParts -= 1
      return this.error(500, 'internal_error', 'The part could not be kept.')
    }
    if (upload.state !== 'open') return this.refuse(409, 'conflict', 'upload_closed', 'The upload is closed.')
    const expected = n === upload.parts ? upload.size - (n - 1) * PART : PART
    if (n < 1 || n > upload.parts || bytes.length !== expected) return this.refuse(400, 'bad_request', 'upload_part_invalid', `Part ${n} must have ${expected} bytes.`)
    const before = held.parts.get(n)
    if (before && (before.length !== bytes.length || before.some((b, i) => b !== bytes[i]))) return this.refuse(409, 'conflict', 'upload_part_changed', `Part ${n} already arrived with other bytes.`)
    held.parts.set(n, bytes.slice())
    upload.missing = upload.missing.filter((x) => x !== n)
    this.received.push({ upload: upload.id, part: n, bytes: bytes.length })
    return new Response(null, { status: 204 })
  }

  private bytes(held: Held): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(held.upload.size)
    for (const [n, bytes] of held.parts) out.set(bytes, (n - 1) * PART)
    return out
  }

  private close(held: Held, body: { seconds?: number } | undefined): Response {
    const { upload, field } = held
    if (upload.state !== 'open') return this.json(200, upload)
    if (upload.missing.length > 0) return this.refuse(409, 'conflict', 'upload_incomplete', `Parts missing: ${upload.missing.join(', ')}.`)
    const kind = TYPES[field.type as FileFieldType]
    const fail = (rule: string, message: string) => {
      this.held.delete(upload.id)
      return this.refuse(422, 'validation_failed', rule, message, field.name)
    }
    const read = contentType(this.bytes(held).slice(0, 16))
    // Like the engine: the container's mark does not tell audio from video; the field decides.
    const accept = field.type === 'file' ? (field as { accept?: readonly string[] }).accept : undefined
    const declared = accept ? declaredType(this.bytes(held), upload.name, accept) : null
    const type = field.type === 'audio' && (read === 'video/mp4' || read === 'video/quicktime') ? 'audio/mp4' : read
    if (accept ? declared === null : !type || !kind.content.includes(type)) return fail('file_type_mismatch', `${field.name} takes ${kind.content.join(', ')}.`)
    if (kind.seconds !== null) {
      if (body?.seconds === undefined) return fail('file_duration_missing', 'Say how many seconds it lasts.')
      const cap = field.max_seconds ?? kind.seconds
      if (body.seconds > cap) return fail('file_too_long', `${field.name} takes at most ${cap} seconds.`)
      upload.seconds = body.seconds
    }
    upload.state = 'closed'
    upload.type = declared ?? type
    return this.json(200, upload)
  }

  private read(held: Held, request: FakeRequest): Response {
    const bytes = this.bytes(held)
    const etag = `"${held.upload.id}"`
    const headers: Record<string, string> = { 'Content-Type': held.upload.type!, ETag: etag, 'Accept-Ranges': 'bytes' }
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '')
    const ifRange = request.headers.get('If-Range')
    if (!range || (ifRange !== null && ifRange !== etag)) return new Response(bytes, { status: 200, headers })
    const last = bytes.length - 1
    const from = range[1] === '' ? Math.max(0, bytes.length - Number(range[2])) : Number(range[1])
    const to = range[1] === '' || range[2] === '' ? last : Math.min(last, Number(range[2]))
    if (from > last || from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.length}` } })
    return new Response(bytes.slice(from, to + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${bytes.length}` } })
  }

  private thumbnail(held: Held): Response {
    if (!held.upload.type?.startsWith('image/')) return this.gone('file')
    return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
  }

  /** Checks what is sent to a file field: the rule that fails, or `null`. */
  check(screen: string, field: FieldRule, sent: unknown, current: FileValue[]): { rule: string; message: string } | null {
    const kind = TYPES[field.type as FileFieldType]
    const bad = { rule: 'invalid_attachment', message: `${field.name} takes a list of uploads and files.` }
    if (!Array.isArray(sent)) return bad
    const seen = new Set<string>()
    for (const entry of sent as FileEntry[]) {
      const id = 'upload' in entry ? entry.upload : 'file' in entry ? entry.file : ''
      if (id === '' || seen.has(id)) return bad
      seen.add(id)
      if (current.some((f) => f.id === id)) continue
      if (!('upload' in entry)) return bad
      const held = this.held.get(id)
      if (!held) return { rule: 'upload_not_found', message: 'There is no such upload.' }
      if (held.upload.screen !== screen || held.upload.field !== field.name) return bad
      if (held.upload.state === 'open') return { rule: 'upload_incomplete', message: 'The upload is not closed.' }
      if (held.upload.state === 'linked') return bad
    }
    const cap = field.max_count ?? kind.count
    return sent.length > cap ? { rule: 'too_many_files', message: `${field.name} takes at most ${cap} files.` } : null
  }

  /** Links what was saved: the field's value as it is read. */
  link(sent: FileEntry[]): FileValue[] {
    return sent.map((entry) => {
      const { upload } = this.held.get('upload' in entry ? entry.upload : entry.file)!
      upload.state = 'linked'
      upload.expires_at = null
      return { id: upload.id, name: upload.name, type: upload.type as FileContentType, size: upload.size, seconds: upload.seconds, thumbnail: upload.type!.startsWith('image/') }
    })
  }
}

/** A device of the fake engine: the names that fit what the field declares and what reading it answers. */
export interface FakeDevice {
  names?: string[]
  /** The value read (`literal` and how it reads), or the rule with which it could not be. */
  answer: { value: string; display: string } | { rule: string; message?: string }
}

const STATUS: Record<string, [number, ErrorCode]> = {
  devices_local_only: [403, 'audience_denied'],
  device_field_required: [400, 'bad_request'],
  device_reading_invalid: [422, 'validation_failed'],
  device_timeout: [504, 'query_timeout'],
}

/** The devices of the fake engine: fixed readings and a listener that the test feeds with `emit`. */
export class FakeDevices {
  private devices = new Map<string, FakeDevice>()
  private listeners = new Map<string, ReadableStreamDefaultController<Uint8Array>>()
  private encoder = new TextEncoder()
  /** Where the machine is, or the rule with which it does not say (by default `devices_unavailable`). */
  location: DeviceLocation | { rule: string; message?: string } = { rule: 'devices_unavailable' }
  /** Every read or listen that arrived, with the device it named. */
  calls: Array<{ what: 'read' | 'listen'; screen: string; field: string; device: string | null }> = []

  constructor(
    private error: FakeError,
    private json: FakeJson,
    private fieldOf: (screen: string, field: string) => FieldRule | null,
  ) {}

  define(screen: string, field: string, device: FakeDevice): void {
    this.devices.set(`${screen}.${field}`, device)
  }

  /** Is anyone listening to the field now? */
  listening(screen: string, field: string): boolean {
    return this.listeners.has(`${screen}.${field}`)
  }

  emit(screen: string, field: string, event: 'state', data: DeviceState): void
  emit(screen: string, field: string, event: 'reading', data: { value: string; display: string }): void
  emit(screen: string, field: string, event: 'error', data: { rule: string; message: string }): void
  emit(screen: string, field: string, event: string, data: Json | DeviceState): void {
    const controller = this.listeners.get(`${screen}.${field}`)
    if (!controller) throw new Error(`FakeDevices.emit: nobody listens to ${screen}.${field}.`)
    const body = event === 'reading' ? { ...data, device: 'Fake device', at: '2026-11-28T10:00:00Z' } : data
    controller.enqueue(this.encoder.encode(`event: ${event}\ndata: ${JSON.stringify(body)}\n\n`))
    if (event === 'error') this.end(screen, field)
  }

  /** Ends the listener, as when the engine closes the stream. */
  end(screen: string, field: string): void {
    this.listeners.get(`${screen}.${field}`)?.close()
    this.listeners.delete(`${screen}.${field}`)
  }

  private refuse(rule: string, message = `The device could not be used (${rule}).`, extra: Json = {}): Response {
    const [status, code] = STATUS[rule] ?? [409, 'conflict']
    return this.error(status, code, message, [{ rule, message, ...extra }])
  }

  route(request: FakeRequest, app: string, signal?: AbortSignal): Response | null {
    if (request.method === 'POST' && request.path === '/v1/devices/location') {
      return 'rule' in this.location ? this.refuse(this.location.rule, this.location.message) : this.json(200, this.location)
    }
    const m = new RegExp(`^/v1/devices/apps/${app}/screens/([^/]+)/fields/([^/]+)/(read|listen)$`).exec(request.path)
    if (!m) return null
    const [, screen, name, what] = m as unknown as [string, string, string, 'read' | 'listen']
    const named = what === 'read' ? ((request.body as { device?: string } | undefined)?.device ?? null) : request.query.get('device')
    this.calls.push({ what, screen, field: name, device: named })
    const field = this.fieldOf(screen, name)
    if (!field) return this.error(404, 'not_found', `Unknown field ${screen}.${name}.`)
    if (!['bluetooth', 'serial'].includes(field.type) || (what === 'listen' && field.mode !== 'listen')) return this.refuse('device_field_required')
    const device = this.devices.get(`${screen}.${name}`)
    if (!device) return this.refuse('device_not_found')
    const names = device.names ?? ['Fake device']
    if (named === null && names.length > 1) return this.refuse('device_ambiguous', 'Several devices fit.', { options: names })
    if (named !== null && !names.includes(named)) return this.refuse('device_not_found')
    if ('rule' in device.answer) return this.refuse(device.answer.rule, device.answer.message)
    if (what === 'read') return this.json(200, { value: device.answer.value, display: device.answer.display, device: named ?? names[0], at: '2026-11-28T10:00:00Z' })
    const key = `${screen}.${name}`
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.listeners.set(key, controller)
        signal?.addEventListener('abort', () => {
          if (this.listeners.get(key) !== controller) return
          this.listeners.delete(key)
          controller.error(new DOMException('aborted', 'AbortError'))
        })
      },
      cancel: () => {
        this.listeners.delete(key)
      },
    })
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
  }
}
