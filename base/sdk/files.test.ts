import { describe, expect, it, vi } from 'vitest'
import { atomEntry } from '../testing/fixtures'
import { FakeEngine } from '../testing/fake-engine'
import { EngineError, FileUpload, FileUrls, fileRule, getUpload, keepFiles, readFile, readFileBlob, readFileThumbnail, UPLOAD_PART_BYTES, uploadEntry, type FileValue, type UploadProgress } from '.'

const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const SCREEN = 'app.docs'

function engine() {
  const fake = new FakeEngine()
  fake.atoms.push(
    atomEntry({
      kind: 'screen',
      id: SCREEN,
      ref: 'screen:app.docs',
      definition: {
        kind: 'screen', id: SCREEN, title: 'Docs', table: 'docs',
        fields: [
          { name: 'name', label: 'Name', type: 'text' },
          { name: 'photos', label: 'Photos', type: 'photo', max_count: 2 },
          { name: 'clip', label: 'Clip', type: 'video', max_seconds: 5 },
        ],
        list: { columns: ['id', 'name'] },
      } as never,
    }),
  )
  return { fake, client: fake.client('en') }
}

/** A fake JPEG of `size` bytes, different at each position. */
function photo(size: number): Blob {
  const bytes = new Uint8Array(size)
  for (let i = 0; i < size; i++) bytes[i] = (i * 31 + (i >> 8)) & 0xff
  bytes.set(JPEG)
  return new Blob([bytes])
}

const source = (content: Blob) => ({ screen: SCREEN, field: 'photos', name: 'a.jpg', content })
const fast = { retryMs: 1 }

/** Uploads, links to a record and returns the file as it is read. */
async function linked(size: number) {
  const { fake, client } = engine()
  const upload = await new FileUpload(client, fake.appId, source(photo(size)), fast).start()
  const { record } = await client.createRecord(fake.appId, SCREEN, { name: 'a', photos: [uploadEntry(upload)] })
  return { fake, client, file: (record.photos as unknown as FileValue[])[0]!, record }
}

describe('files · upload', () => {
  it('sends 1 MiB parts raw, with progress, and closes with the type the engine reads', async () => {
    const { fake, client } = engine()
    const size = UPLOAD_PART_BYTES * 2 + 10
    const progress: UploadProgress[] = []
    const upload = new FileUpload(client, fake.appId, source(photo(size)), { ...fast, onProgress: (p) => progress.push(p) })
    const done = await upload.start()
    expect(done).toMatchObject({ state: 'closed', type: 'image/jpeg', missing: [], parts: 3 })
    expect(upload.phase).toBe('done')
    expect(fake.files.received.map((p) => [p.part, p.bytes])).toEqual([[1, UPLOAD_PART_BYTES], [2, UPLOAD_PART_BYTES], [3, 10]])
    expect(progress.map((p) => p.sent)).toEqual([0, UPLOAD_PART_BYTES, UPLOAD_PART_BYTES * 2, size])
    expect(progress.at(-1)).toEqual({ sent: size, total: size })
    const put = fake.requests.find((r) => r.method === 'PUT')!
    expect(put.headers.get('Content-Type')).toBe('application/octet-stream')
    expect(put.headers.get('Authorization')).toBe(`Bearer ${fake.token}`)
    // Again, already finished: the same one, without requests.
    const before = fake.requests.length
    expect(await upload.start()).toBe(done)
    expect(fake.requests.length).toBe(before)
  })

  it('retries a part that fails by itself; once the attempts run out it fails and another start() resumes with the missing ones', async () => {
    const { fake, client } = engine()
    const size = UPLOAD_PART_BYTES * 3
    fake.files.failParts = 2
    expect((await new FileUpload(client, fake.appId, source(photo(size)), fast).start()).state).toBe('closed')

    fake.files.received = []
    const sent: number[] = []
    const upload = new FileUpload(client, fake.appId, source(photo(size)), { retries: 0, retryMs: 1, onProgress: (p) => {
      sent.push(p.sent)
      if (p.sent === UPLOAD_PART_BYTES && sent.length === 2) fake.files.failParts = 1
    } })
    await expect(upload.start()).rejects.toMatchObject({ status: 500 })
    expect(upload.phase).toBe('failed')
    const id = upload.id!
    expect((await getUpload(client, fake.appId, id)).missing).toEqual([2, 3])
    sent.length = 0
    expect((await upload.start()).id).toBe(id)
    expect(sent[0]).toBe(UPLOAD_PART_BYTES)
    expect(fake.files.received.map((p) => p.part)).toEqual([1, 2, 3])
  })

  it('if the engine already threw it away, resuming starts another', async () => {
    const { fake, client } = engine()
    fake.files.failParts = 1
    const upload = new FileUpload(client, fake.appId, source(photo(20)), { retries: 0 })
    await expect(upload.start()).rejects.toBeInstanceOf(EngineError)
    const lost = upload.id!
    fake.files.drop(lost)
    const done = await upload.start()
    expect(done.state).toBe('closed')
    expect(done.id).not.toBe(lost)
  })

  it('cancelling stops it, throws it away in the engine and the promise is rejected with AbortError', async () => {
    const { fake, client } = engine()
    let cancelling: Promise<void> | undefined
    const upload = new FileUpload(client, fake.appId, source(photo(UPLOAD_PART_BYTES * 3)), { ...fast, onProgress: (p) => {
      if (p.sent === UPLOAD_PART_BYTES) cancelling = upload.cancel()
    } })
    await expect(upload.start()).rejects.toMatchObject({ name: 'AbortError' })
    await cancelling
    expect(upload.phase).toBe('cancelled')
    expect(fake.files.cancelled).toHaveLength(1)
    expect(fake.files.upload(fake.files.cancelled[0]!)).toBeNull()
    expect(fake.files.received).toHaveLength(1)
    await expect(upload.start()).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('an engine rejection carries its rule and is not retried', async () => {
    const { fake, client } = engine()
    const big = new FileUpload(client, fake.appId, source(photo(11 * UPLOAD_PART_BYTES)), fast)
    expect(fileRule(await big.start().catch((e: unknown) => e))).toBe('file_too_large')
    expect(fake.requests.filter((r) => r.path.endsWith('/uploads'))).toHaveLength(1)

    const wrong = new FileUpload(client, fake.appId, source(new Blob([new Uint8Array([1, 2, 3])])), fast)
    const error = await wrong.start().catch((e: unknown) => e)
    expect(fileRule(error)).toBe('file_type_mismatch')
    expect((error as EngineError).details[0]!.field).toBe('photos')
    expect(wrong.id).toBeNull()

    const mp4 = new Blob([new Uint8Array([0, 0, 0, 8, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])])
    const clip = (seconds?: number) => new FileUpload(client, fake.appId, { screen: SCREEN, field: 'clip', name: 'a.mp4', content: mp4, seconds }, fast).start()
    expect(fileRule(await clip().catch((e: unknown) => e))).toBe('file_duration_missing')
    expect(fileRule(await clip(6).catch((e: unknown) => e))).toBe('file_too_long')
    expect(await clip(4)).toMatchObject({ type: 'video/mp4', seconds: 4 })
  })

  it('saving links; the ones it already had are named by file, in their order, and removing is not naming it', async () => {
    const { fake, client, file, record } = await linked(30)
    expect(file).toMatchObject({ name: 'a.jpg', type: 'image/jpeg', size: 30, thumbnail: true })
    const other = await new FileUpload(client, fake.appId, source(photo(40)), fast).start()
    const both = await client.updateRecord(fake.appId, SCREEN, record.id, { photos: [uploadEntry(other), ...keepFiles([file])] })
    expect((both.record.photos as unknown as FileValue[]).map((f) => f.id)).toEqual([other.id, file.id])
    const third = await new FileUpload(client, fake.appId, source(photo(50)), fast).start()
    const refused = client.updateRecord(fake.appId, SCREEN, record.id, { photos: [...keepFiles(both.record.photos as unknown as FileValue[]), uploadEntry(third)] })
    expect(fileRule(await refused.catch((e: unknown) => e))).toBe('too_many_files')
    const none = await client.updateRecord(fake.appId, SCREEN, record.id, { photos: [] })
    expect(none.record.photos).toEqual([])
  })
})

describe('files · read', () => {
  it('whole, by range, from an old If-Range and outside the file', async () => {
    const { fake, client, file } = await linked(1000)
    const whole = await readFile(client, fake.appId, file.id)
    expect(whole).toMatchObject({ partial: false, total: 1000, type: 'image/jpeg' })
    const part = await readFile(client, fake.appId, file.id, { range: { from: 10, to: 19 }, ifRange: whole.etag! })
    expect(part).toMatchObject({ partial: true, total: 1000 })
    expect([...part.bytes]).toEqual([...whole.bytes.slice(10, 20)])
    expect((await readFile(client, fake.appId, file.id, { range: { from: 10 }, ifRange: '"other"' })).partial).toBe(false)
    await expect(readFile(client, fake.appId, file.id, { range: { from: 1000 } })).rejects.toMatchObject({ status: 416 })
  })

  it('the whole file by ranges, with progress, and a cut repeats only its range', async () => {
    const { fake, client, file } = await linked(1000)
    const original = fake.fetch
    let cut = 0
    const flaky = fake.client()
    Object.assign(flaky, { fetchImpl: async (...a: Parameters<typeof fetch>) => {
      if (String(a[0]).includes('/files/') && ++cut === 2) throw new TypeError('network')
      return original(...a)
    } })
    const seen: number[] = []
    const before = fake.requests.length
    const blob = await readFileBlob(flaky, fake.appId, file.id, { rangeBytes: 400, retryMs: 1, onProgress: (p) => seen.push(p.received) })
    expect(seen).toEqual([400, 800, 1000])
    expect(fake.requests.length - before).toBe(3)
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual((await readFile(client, fake.appId, file.id)).bytes)
    expect(blob.type).toBe('image/jpeg')
    expect((await readFileThumbnail(client, fake.appId, file.id)).type).toBe('image/jpeg')
  })

  it('a file that no record has is not read', async () => {
    const { fake, client } = engine()
    const upload = await new FileUpload(client, fake.appId, source(photo(20)), fast).start()
    expect(fileRule(await readFile(client, fake.appId, upload.id).catch((e: unknown) => e))).toBe('file_not_found')
  })

  it('object URLs are shared, downloaded once and the last one to release it frees it', async () => {
    const { fake, client, file } = await linked(50)
    const created: string[] = []
    const revoked: string[] = []
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      created.push(`blob:${created.length}`)
      return created.at(-1)!
    })
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void revoked.push(u))
    try {
      const urls = new FileUrls(client, fake.appId)
      const a = urls.acquire(file.id)
      const b = urls.acquire(file.id)
      expect(await a.url).toBe(await b.url)
      expect(created).toEqual(['blob:0'])
      a.release()
      a.release()
      await Promise.resolve()
      expect(revoked).toEqual([])
      b.release()
      await vi.waitFor(() => expect(revoked).toEqual(['blob:0']))
      // Releasing it before it arrives: no live URL remains.
      const late = urls.acquire(file.id, 'thumbnail')
      late.release()
      await late.url.catch(() => {})
      expect(created).toHaveLength(1)
      // A failure is not kept.
      const bad = urls.acquire('nope')
      await expect(bad.url).rejects.toBeInstanceOf(EngineError)
      await expect(urls.acquire('nope').url).rejects.toBeInstanceOf(EngineError)
      expect(fake.requests.filter((r) => r.path.endsWith('/files/nope'))).toHaveLength(2)
    } finally {
      create.mockRestore()
      revoke.mockRestore()
    }
  })
})
