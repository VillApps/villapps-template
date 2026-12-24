import { describe, expect, it, vi } from 'vitest'
import { acceptedBrand, badgeOf, captureName, captureProblem, clock, fileLimits, fitPhoto, mp4Seconds, nearSizeLimit, onlyDownloads, recordingFormat, recordingSeconds, sizeText, usdzFits } from './media'

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const text = (s: string) => [...s].map((c) => c.charCodeAt(0))
const box = (type: string, body: number[]) => [...u32(body.length + 8), ...text(type), ...body]
const blob = (...parts: number[][]) => new Blob([new Uint8Array(parts.flat())])
const ftyp = (major: string, ...compatible: string[]) => box('ftyp', [...text(major), ...u32(0), ...compatible.flatMap(text)])
const mvhd = (scale: number, units: number) => box('mvhd', [...u32(0), ...u32(0), ...u32(0), ...u32(scale), ...u32(units)])

describe('limits and capture', () => {
  it('uses the app file limit and caps each media field at the machine ceiling', () => {
    const profile = { file_max_bytes: 4096 * 1_048_576, file_limit_set: true }
    expect(fileLimits('file', {}, profile).mb).toBe(4096)
    expect(fileLimits('file', {}, { ...profile, file_limit_set: false }).mb).toBe(10)
    expect(fileLimits('video', { max_mb: 30 }, profile).mb).toBe(30)
    const small = { file_limit_set: false, file_max_bytes: 2_621_440 }
    for (const kind of ['file', 'video', 'photo', 'scan', 'audio'] as const) {
      expect(fileLimits(kind, {}, small)).toMatchObject({ mb: 2.5, bytes: small.file_max_bytes })
    }
  })

  it('those of each type, or those the field declares', () => {
    expect(fileLimits('photo', {})).toMatchObject({ mb: 10, count: 10, seconds: null, bytes: 10 * 1_048_576 })
    expect(fileLimits('photo', { max_mb: 3, max_count: 2 })).toMatchObject({ mb: 3, count: 2 })
    expect(fileLimits('video', {})).toMatchObject({ mb: 25, count: 1, seconds: 60 })
    expect(fileLimits('audio', { max_seconds: 30 })).toMatchObject({ mb: 10, seconds: 30 })
    expect(fileLimits('scan', {})).toMatchObject({ mb: 50, count: 1 })
    expect(fileLimits('file', { max_mb: 99 })).toMatchObject({ mb: 10, count: 1 })
    expect(fileLimits('scan', { max_count: 3 }).count).toBe(3)
    expect(fileLimits('photo', { max_count: 200 }).count).toBe(200)
  })

  it('a file field offers what it declares; without declaring, what it always took', () => {
    expect(fileLimits('file', {})).toMatchObject({ kinds: null, photo: true, accept: 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf' })
    const table = fileLimits('file', { accept: ['csv', 'xlsx'] })
    expect(table).toMatchObject({ kinds: ['CSV', 'XLSX'], photo: false })
    expect(table.accept.split(',')).toEqual(expect.arrayContaining(['.csv', 'text/csv', '.xlsx']))
    expect(fileLimits('file', { accept: ['any'] })).toMatchObject({ kinds: 'any', photo: true, accept: '' })
    expect(fileLimits('photo', { accept: ['any'] })).toMatchObject({ kinds: null, photo: true })
  })

  it('says what a file is and whether the page only downloads it', () => {
    expect([badgeOf('text/csv', 'x'), badgeOf('application/octet-stream', 'plan.dwg'), badgeOf('application/octet-stream', 'plan')]).toEqual(['CSV', 'DWG', ''])
    expect(['image/svg+xml', 'text/html', 'text/csv', 'application/octet-stream', ''].every(onlyDownloads)).toBe(true)
    expect(['image/jpeg', 'image/png', 'application/pdf', 'video/mp4', 'audio/mp4'].some(onlyDownloads)).toBe(false)
  })

  it('only MP4 with H.264 and AAC is recorded: with webm alone, there is no format', () => {
    expect(recordingFormat('video', true, () => true)).toBe('video/mp4;codecs=avc1.42E01F,mp4a.40.2')
    expect(recordingFormat('video', false, () => true)).toBe('video/mp4;codecs=avc1.42E01F')
    expect(recordingFormat('video', true, (m) => m.startsWith('video/webm'))).toBeNull()
    expect(recordingFormat('audio', true, (m) => m === 'audio/mp4;codecs=mp4a.40.2')).toBe('audio/mp4;codecs=mp4a.40.2')
    expect(recordingFormat('audio', true, (m) => m.includes('webm'))).toBeNull()
  })

  it('records what the field says or what fits in its size', () => {
    expect(recordingSeconds('video', fileLimits('video', {}))).toBe(60)
    expect(recordingSeconds('video', fileLimits('video', { max_mb: 1 }))).toBe(3)
    expect(recordingSeconds('audio', fileLimits('audio', {}))).toBe(600)
    expect(nearSizeLimit(10, { at: 9, bytes: 900 }, 1000)).toBe(true)
    expect(nearSizeLimit(10, { at: 9, bytes: 500 }, 1000)).toBe(false)
    expect(nearSizeLimit(1.5, { at: 1, bytes: 999 }, 1000)).toBe(false)
  })

  it('says what happened to the camera by the error name', () => {
    const of = (name: string) => captureProblem(new DOMException('x', name))
    expect([of('NotAllowedError'), of('NotFoundError'), of('NotReadableError'), of('Other')]).toEqual(['denied', 'none', 'busy', 'failed'])
  })

  it('each capture carries its time and does not repeat a name', () => {
    const at = new Date(2026, 10, 28, 9, 5, 7)
    expect(captureName('photo', at, new Set())).toBe('photo_20261128_090507.jpg')
    expect(captureName('audio', at, new Set(['audio_20261128_090507.m4a', 'audio_20261128_090507_2.m4a']))).toBe('audio_20261128_090507_3.m4a')
  })

  it('a photo that does not fit is made smaller until it fits', async () => {
    const encode = vi.fn(async (w: number, h: number) => new Blob([new Uint8Array(w * h)]))
    expect((await fitPhoto(encode, 100, 100, 6000))!.size).toBe(75 * 75)
    expect(encode.mock.calls).toEqual([[100, 100], [75, 75]])
    expect(await fitPhoto(async () => null, 10, 10, 1)).toBeNull()
  })
})

describe('containers', () => {
  it('the duration comes from the MP4 header, also that of a fragmented file that states it', async () => {
    expect(await mp4Seconds(blob(ftyp('isom'), box('mdat', [1, 2, 3]), box('moov', mvhd(1000, 12_500))))).toBe(12.5)
    expect(await mp4Seconds(blob(ftyp('isom'), box('moov', [...mvhd(1000, 0), ...box('mvex', box('mehd', [...u32(0), ...u32(4000)]))])))).toBe(4)
    expect(await mp4Seconds(blob(ftyp('isom'), box('moov', mvhd(1000, 0))))).toBeNull()
    expect(await mp4Seconds(blob(text('not a video at all')))).toBeNull()
    expect(await mp4Seconds(new Blob([]))).toBeNull()
  })

  it('what was recorded comes out with a brand the engine knows, if it has one', async () => {
    const major = async (b: Blob) => new TextDecoder().decode((await (await acceptedBrand(b)).arrayBuffer()).slice(8, 12))
    expect(await major(blob(ftyp('iso5', 'iso6', 'mp41'), box('moov', [])))).toBe('mp41')
    expect(await major(blob(ftyp('mp42', 'isom')))).toBe('mp42')
    expect(await major(blob(ftyp('dash', 'iso6')))).toBe('dash')
    const changed = await acceptedBrand(blob(ftyp('iso5', 'isom'), box('mdat', [7, 8, 9])))
    expect(changed.size).toBe(20 + 11)
  })

  it('a scan is only opened if it is an uncompressed USDZ that fits', () => {
    const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255)
    const zip = (name: string, method: number, size: number) => {
      const n = text(name)
      const local = [...le(0x04034b50, 4), ...le(0, 4), ...le(method, 2), ...le(0, 8), ...le(size, 4), ...le(size, 4), ...le(n.length, 2), ...le(0, 2), ...n, ...new Array(size).fill(1)]
      const central = [...le(0x02014b50, 4), ...le(0, 6), ...le(method, 2), ...le(0, 8), ...le(size, 4), ...le(size, 4), ...le(n.length, 2), ...le(0, 12), ...le(0, 4), ...n]
      return new Uint8Array([...local, ...central, ...le(0x06054b50, 4), ...le(0, 4), ...le(1, 2), ...le(1, 2), ...le(central.length, 4), ...le(local.length, 4), ...le(0, 2)])
    }
    expect(usdzFits(zip('a.usdc', 0, 10), 1000)).toBe(true)
    expect(usdzFits(zip('a.exe', 0, 10), 1000)).toBe(false)
    expect(usdzFits(zip('a.usdc', 8, 10), 1000)).toBe(false)
    expect(usdzFits(zip('a.usdc', 0, 10), 50)).toBe(false)
    expect(usdzFits(zip('a.usdc', 0, 10).slice(0, 60), 1000)).toBe(false)
    expect(usdzFits(new Uint8Array(5), 1000)).toBe(false)
  })

  it('times and sizes as displayed', () => {
    expect([clock(7), clock(65), clock(3725)]).toEqual(['0:07', '1:05', '1:02:05'])
    expect([sizeText(500, 'en'), sizeText(1536, 'en'), sizeText(3 * 1_048_576, 'en')]).toEqual(['500 B', '1.5 kB', '3 MB'])
  })
})
