import type { AppStatus, FieldTypeKeys, FileFieldType } from '../../../sdk'

// The pure parts of file fields: their limits, what is recorded with, how long it lasts and how it looks. No React.

const MIB = 1_048_576

/** What each type admits when the field says nothing else (`files.yaml`). */
const KINDS: Record<FileFieldType, { accept: string; mb: number; seconds: number | null; count: number }> = {
  file: { accept: 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf', mb: 10, seconds: null, count: 1 },
  photo: { accept: 'image/jpeg,image/png,.jpg,.jpeg,.png', mb: 10, seconds: null, count: 10 },
  video: { accept: 'video/mp4,video/quicktime,.mp4,.m4v,.mov', mb: 25, seconds: 60, count: 1 },
  audio: { accept: 'audio/mp4,audio/x-m4a,.m4a', mb: 10, seconds: 600, count: 1 },
  scan: { accept: '', mb: 50, seconds: null, count: 1 },
}

const OFFICE = 'application/vnd.openxmlformats-officedocument.'

/** What a `file` field can declare in `accept`, for the chooser. `any` leaves the chooser open. */
const PICKED: Record<string, string> = {
  jpeg: 'image/jpeg,.jpg,.jpeg',
  png: 'image/png,.png',
  pdf: 'application/pdf,.pdf',
  xlsx: `${OFFICE}spreadsheetml.sheet,.xlsx`,
  docx: `${OFFICE}wordprocessingml.document,.docx`,
  pptx: `${OFFICE}presentationml.presentation,.pptx`,
  csv: 'text/csv,.csv',
  txt: 'text/plain,.txt',
  json: 'application/json,.json',
  xml: 'application/xml,text/xml,.xml',
  zip: 'application/zip,.zip',
}

const BADGES: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'application/pdf': 'PDF',
  'video/mp4': 'MP4',
  'video/quicktime': 'MOV',
  'audio/mp4': 'M4A',
  'model/vnd.usdz+zip': '3D',
  [`${OFFICE}spreadsheetml.sheet`]: 'XLSX',
  [`${OFFICE}wordprocessingml.document`]: 'DOCX',
  [`${OFFICE}presentationml.presentation`]: 'PPTX',
  'text/csv': 'CSV',
  'text/plain': 'TXT',
  'application/json': 'JSON',
  'application/xml': 'XML',
  'application/zip': 'ZIP',
}

/** The name of what a file is: by its type or, if the type says nothing, by how its name ends. Empty when neither says. */
export function badgeOf(type: string, name: string): string {
  return BADGES[type] ?? (/\.([^.\s]{1,8})$/.exec(name)?.[1] ?? '').toUpperCase()
}

/** Does the page only download it? What is not of the types the engine always checked by signature is never shown. */
export const onlyDownloads = (type: string): boolean => !/^(image\/(jpeg|png)|application\/pdf|video\/(mp4|quicktime)|audio\/mp4|model\/vnd\.usdz\+zip)$/.test(type)

export interface FileLimits {
  /** For the `accept` of whoever picks; the engine reads the type from the content. */
  accept: string
  /** What the field declares in `accept`, as it is named to a person; `null` if it declares nothing, `'any'` for any file. */
  kinds: string[] | 'any' | null
  /** Does a photo taken here fit in the field? */
  photo: boolean
  mb: number
  bytes: number
  seconds: number | null
  count: number
}

/** A field's limits: those it declares or those of its type. The engine enforces them; here they are stated and they bound what is captured. */
export function fileLimits(kind: FileFieldType, field: Pick<FieldTypeKeys, 'max_mb' | 'max_seconds' | 'max_count'> & { accept?: readonly string[] }, profile?: Pick<AppStatus, 'file_max_bytes' | 'file_limit_set'> | null): FileLimits {
  const k = KINDS[kind]
  const ceiling = profile?.file_max_bytes
  const declared = kind === 'file' ? k.mb : (field.max_mb ?? k.mb)
  const bytes = kind === 'file' && profile?.file_limit_set && ceiling !== undefined
    ? ceiling
    : Math.min(declared * MIB, ceiling ?? Infinity)
  const declares = kind === 'file' ? (field.accept ?? null) : null
  const any = declares?.includes('any') ?? false
  const accept = any ? '' : declares ? declares.map((d) => PICKED[d] ?? '').filter(Boolean).join(',') : k.accept
  const kinds = any ? 'any' : declares ? declares.map((d) => d.toUpperCase()) : null
  const photo = kind === 'photo' || (kind === 'file' && (declares === null || any || declares.includes('jpeg')))
  return { accept, kinds, photo, mb: bytes / MIB, bytes, seconds: k.seconds === null ? null : (field.max_seconds ?? k.seconds), count: kind === 'photo' || kind === 'scan' ? (field.max_count ?? k.count) : k.count }
}

// — recording —

export type Recordable = 'video' | 'audio'

export const VIDEO_BITS = 2_500_000
export const AUDIO_BITS = 64_000

// Baseline first: every phone decodes it. Never plain `video/mp4`: some browsers slip Opus into it.
const VIDEO_FORMATS = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.4D401F,mp4a.40.2', 'video/mp4;codecs=avc1.64001F,mp4a.40.2']
const AUDIO_FORMATS = ['audio/mp4;codecs=mp4a.40.2']

/** With which format this browser can record something the engine accepts (MP4 with H.264 and AAC), or `null`: then nothing is recorded. */
export function recordingFormat(kind: Recordable, sound: boolean, accepts: (mime: string) => boolean): string | null {
  const formats = kind === 'audio' ? AUDIO_FORMATS : sound ? VIDEO_FORMATS : VIDEO_FORMATS.map((f) => f.replace(',mp4a.40.2', ''))
  return formats.find(accepts) ?? null
}

/** How many seconds may be recorded: the field's, or what fits in its size at the requested rate (with a 5 % margin). */
export function recordingSeconds(kind: Recordable, limits: FileLimits): number {
  const bits = kind === 'video' ? VIDEO_BITS + AUDIO_BITS : AUDIO_BITS
  return Math.max(1, Math.min(limits.seconds ?? Infinity, Math.floor((limits.bytes * 8 * 0.95) / bits)))
}

/** Is what was recorded, projected to now by its rate, already close to the size that fits? Before 2 s the rate says nothing. */
export function nearSizeLimit(now: number, last: { at: number; bytes: number } | null, limit: number): boolean {
  if (!last || last.at < 2) return false
  return last.bytes + (last.bytes / last.at) * (now - last.at) >= limit * 0.97
}

export type CaptureProblem = 'denied' | 'none' | 'busy' | 'failed'

/** What happened to `getUserMedia`, by the name of its error. */
export function captureProblem(error: unknown): CaptureProblem {
  const name = (error as { name?: string } | null)?.name ?? ''
  if (['NotAllowedError', 'SecurityError', 'PermissionDeniedError'].includes(name)) return 'denied'
  if (['NotFoundError', 'OverconstrainedError', 'DevicesNotFoundError'].includes(name)) return 'none'
  if (['NotReadableError', 'AbortError', 'TrackStartError'].includes(name)) return 'busy'
  return 'failed'
}

const two = (n: number) => String(n).padStart(2, '0')

/** `photo_YYYYMMDD_HHMMSS.jpg` at local time; `_2`, `_3`… if one like that is already in the field. */
export function captureName(what: 'photo' | Recordable, at: Date, taken: ReadonlySet<string>): string {
  const base = `${what}_${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}_${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`
  const extension = { photo: 'jpg', video: 'mp4', audio: 'm4a' }[what]
  let name = `${base}.${extension}`
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}.${extension}`
  return name
}

/** A JPEG photo that fits in `bytes`: at its size and, if it does not fit, smaller each time. `null` if even that was not possible. */
export async function fitPhoto(encode: (width: number, height: number) => Promise<Blob | null>, width: number, height: number, bytes: number): Promise<Blob | null> {
  for (let scale = 1; Math.min(width, height) * scale >= 1; scale *= 0.75) {
    const blob = await encode(Math.round(width * scale), Math.round(height * scale))
    if (!blob) return null
    if (blob.size <= bytes) return blob
  }
  return null
}

// — MP4: duration and brand —

const BRANDS = ['qt  ', 'isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4A ']
const ascii = (view: DataView, at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))
const read = async (blob: Blob, from: number, to: number) => new DataView(await blob.slice(from, to).arrayBuffer())

/** The boxes in `[from, to)` of an MP4: their type and where their content is. */
async function boxes(blob: Blob, from: number, to: number): Promise<Array<{ type: string; start: number; end: number }>> {
  const out: Array<{ type: string; start: number; end: number }> = []
  for (let at = from; at + 8 <= to; ) {
    const head = await read(blob, at, Math.min(at + 16, to))
    const short = head.getUint32(0)
    const size = short === 1 && head.byteLength >= 16 ? Number(head.getBigUint64(8)) : short === 0 ? to - at : short
    const header = short === 1 ? 16 : 8
    if (size < header || at + size > to) break
    out.push({ type: ascii(head, 4), start: at + header, end: at + size })
    at += size
  }
  return out
}

/** The duration an MP4, MOV or M4A states in its header; `null` if it does not state one (or it is not one). */
export async function mp4Seconds(blob: Blob): Promise<number | null> {
  const moov = (await boxes(blob, 0, blob.size)).find((b) => b.type === 'moov')
  if (!moov) return null
  const inside = await boxes(blob, moov.start, moov.end)
  const mvhd = inside.find((b) => b.type === 'mvhd')
  if (!mvhd) return null
  const view = await read(blob, mvhd.start, Math.min(mvhd.end, mvhd.start + 32))
  const long = view.byteLength > 0 && view.getUint8(0) === 1
  if (view.byteLength < (long ? 32 : 20)) return null
  const scale = view.getUint32(long ? 20 : 12)
  const units = long ? Number(view.getBigUint64(24)) : view.getUint32(16)
  if (scale > 0 && units > 0 && units !== 0xffffffff) return units / scale
  // In fragmented files the duration is, if present, in `mvex/mehd`.
  const mvex = inside.find((b) => b.type === 'mvex')
  const mehd = mvex ? (await boxes(blob, mvex.start, mvex.end)).find((b) => b.type === 'mehd') : undefined
  if (!mehd || scale === 0) return null
  const m = await read(blob, mehd.start, mehd.end)
  if (m.byteLength < 8) return null
  const total = m.getUint8(0) === 1 ? (m.byteLength >= 12 ? Number(m.getBigUint64(4)) : 0) : m.getUint32(4)
  return total > 0 ? total / scale : null
}

/** The duration the browser's player reads, or `null` if it could not open it within 10 s. */
function playerSeconds(blob: Blob, kind: Recordable): Promise<number | null> {
  return new Promise((resolve) => {
    const player = document.createElement(kind)
    const url = URL.createObjectURL(blob)
    const end = (seconds: number | null) => {
      clearTimeout(timer)
      player.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(seconds)
    }
    const timer = setTimeout(() => end(null), 10_000)
    const look = () => {
      if (Number.isFinite(player.duration) && player.duration > 0) end(player.duration)
      // Without a duration in the header the browser discovers it by seeking to the end.
      else if (player.duration === Infinity) player.currentTime = 1e7
    }
    player.preload = 'metadata'
    player.onloadedmetadata = look
    player.ondurationchange = look
    player.onerror = () => end(null)
    player.src = url
  })
}

/** How long a chosen video or audio lasts; `undefined` if it could not be found out (the engine rejects it with its rule). */
export async function mediaSeconds(blob: Blob, kind: Recordable): Promise<number | undefined> {
  const declared = await mp4Seconds(blob)
  return declared ?? (await playerSeconds(blob, kind)) ?? undefined
}

/**
 * What was recorded, with a brand among those the engine knows: some browsers put the fragment brand (`iso5`…) first and
 * carry the other in the compatible list; that one is moved forward. With none, it stays as it is and the engine says why not.
 */
export async function acceptedBrand(blob: Blob): Promise<Blob> {
  const head = await read(blob, 0, Math.min(blob.size, 256))
  if (head.byteLength < 16 || ascii(head, 4) !== 'ftyp' || BRANDS.includes(ascii(head, 8))) return blob
  const end = Math.min(head.getUint32(0), head.byteLength)
  for (let at = 16; at + 4 <= end; at += 4) {
    const brand = ascii(head, at)
    if (BRANDS.includes(brand) && brand !== 'qt  ') return new Blob([blob.slice(0, 8), brand, blob.slice(12)], { type: blob.type })
  }
  return blob
}

// — scan —

/**
 * Can this USDZ be opened in 3D? Its signature, and each entry stored uncompressed and inside the file, with a sum that
 * does not exceed `limit`: whoever reads it decompresses all the entries, and the file was made by someone else.
 */
export function usdzFits(bytes: Uint8Array, limit: number): boolean {
  const n = bytes.length
  if (n < 30 || n > limit) return false
  const view = new DataView(bytes.buffer, bytes.byteOffset, n)
  const u2 = (at: number) => view.getUint16(at, true)
  const u4 = (at: number) => view.getUint32(at, true)
  if (u4(0) !== 0x04034b50 || u2(8) !== 0 || 30 + u2(26) > n) return false
  const first = new TextDecoder().decode(bytes.subarray(30, 30 + u2(26))).toLowerCase()
  if (!/\.(usdc|usda|usd)$/.test(first)) return false
  let end = n - 22
  while (u4(end) !== 0x06054b50) {
    if (end <= 0 || n - end > 65_558) return false
    end -= 1
  }
  const entries = u2(end + 8)
  let at = u4(end + 16)
  if (entries === 0 || entries === 0xffff || at === 0xffffffff) return false
  let total = 0
  for (let i = 0; i < entries; i++) {
    if (at + 46 > n || u4(at) !== 0x02014b50) return false
    const size = u4(at + 24)
    const local = u4(at + 42)
    if (u2(at + 10) !== 0 || u4(at + 20) !== size || local + 30 > n || u4(local) !== 0x04034b50 || u2(local + 8) !== 0) return false
    if (local + 30 + u2(local + 26) + u2(local + 28) + size > n) return false
    total += size
    if (total > limit) return false
    at += 46 + u2(at + 28) + u2(at + 30) + u2(at + 32)
  }
  return true
}

// — for display —

/** `m:ss`, or `h:mm:ss` from one hour on. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const rest = `${h > 0 ? two(Math.floor((s % 3600) / 60)) : Math.floor(s / 60)}:${two(s % 60)}`
  return h > 0 ? `${h}:${rest}` : rest
}

/** The size in units of 1024, the same ones the caps are measured in. */
export function sizeText(bytes: number, locale: string): string {
  const number = (n: number, digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n)
  if (bytes >= MIB) return `${number(bytes / MIB, 1)} MB`
  return bytes >= 1024 ? `${number(bytes / 1024, 1)} kB` : `${number(bytes, 0)} B`
}
