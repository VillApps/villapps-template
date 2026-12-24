import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FieldRule, FileValue } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { atomEntry } from '../../../testing/fixtures'
import { renderApp } from '../../../testing/render'

// The five file-bearing types in capture: upload, reorder, remove, save, discard, view, take and record.

vi.mock('../fields/ScanModel', async () => {
  const { createElement, useEffect } = await import('react')
  return {
    default: ({ label, onShown }: { label: string; onShown: () => void }) => {
      useEffect(onShown, [])
      return createElement('div', { role: 'img', 'aria-label': label, 'data-model': 'true' })
    },
  }
})

const FIELDS: FieldRule[] = [
  { name: 'name', label: 'Name', type: 'text', required: true },
  { name: 'photos', label: 'Photos', type: 'photo', max_count: 3 },
  { name: 'doc', label: 'Document', type: 'file' },
  { name: 'clip', label: 'Clip', type: 'video', max_seconds: 10 },
  { name: 'voice', label: 'Voice', type: 'audio' },
  { name: 'scan', label: 'Scan', type: 'scan', mode: 'space' },
]

function engine(fields = FIELDS) {
  const fake = new FakeEngine()
  fake.atoms.push(
    atomEntry({
      kind: 'screen', id: 'app.gear', ref: 'screen:app.gear',
      definition: { kind: 'screen', id: 'app.gear', title: 'Gear', table: 'gear', fields, list: { columns: ['id', 'name'] }, allows: ['create', 'edit', 'delete'] } as never,
    }),
  )
  fake.setDefinition(fake.appId, { ...(fake.entry(fake.appId).definition as object), home: 'app.gear' })
  fake.setDefinition('app.main', { kind: 'menu', id: 'app.main', entries: [{ label: 'Gear', screen: 'app.gear' }] })
  return fake
}

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const chars = (s: string) => [...s].map((c) => c.charCodeAt(0))
const jpeg = (name: string, size = 64) => new File([new Uint8Array(size).fill(1).map((x, i) => [0xff, 0xd8, 0xff][i] ?? x)], name, { type: 'image/jpeg' })
const pdf = (name: string) => new File([new Uint8Array(chars('%PDF-1.7 '))], name, { type: 'application/pdf' })
const mp4Bytes = (seconds: number) => {
  const mvhd = [...u32(28), ...chars('mvhd'), ...u32(0), ...u32(0), ...u32(0), ...u32(1000), ...u32(seconds * 1000)]
  return new Uint8Array([...u32(16), ...chars('ftypisom'), ...u32(0), ...u32(mvhd.length + 8), ...chars('moov'), ...mvhd])
}
const video = (name: string, seconds: number) => new File([mp4Bytes(seconds)], name, { type: 'video/mp4' })

/** The engine refused a file next to its field: the person reads the sentence, and the code stays on the element. */
async function refused(box: HTMLElement, rule: string) {
  const said = await waitFor(() => box.querySelector(`[data-rule="${rule}"]`) ?? Promise.reject(new Error(rule)))
  expect(said).toBeInTheDocument()
  expect(said.textContent).toMatch(/\w+ \w+/)
  expect(said).not.toHaveTextContent(rule)
}

/** Uploads and links a file, as if the record already had it. */
async function stored(fake: FakeEngine, field: string, file: File, seconds?: number): Promise<FileValue> {
  const { FileUpload, uploadEntry } = await import('../../../sdk')
  const upload = new FileUpload(fake.client(), fake.appId, { screen: 'app.gear', field, name: file.name, content: file, seconds })
  await upload.start()
  return fake.files.link([uploadEntry({ id: upload.id! })])[0]!
}

const open: string[] = []
let revoked: string[] = []
beforeEach(() => {
  revoked = []
  let n = 0
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:test/${++n}`
    open.push(url)
    return url
  })
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(HTMLVideoElement.prototype, 'videoWidth')
  Reflect.deleteProperty(HTMLVideoElement.prototype, 'videoHeight')
})

async function newRecord(fake: FakeEngine) {
  const user = userEvent.setup()
  const view = renderApp(fake)
  await user.click(await screen.findByRole('button', { name: 'New' }))
  await user.type(await screen.findByLabelText(/^Name/), 'Scale')
  const input = async (label: string) => (await screen.findByLabelText(label, { selector: 'input[type=file]' })) as HTMLInputElement
  return { user, input, field: (name: string) => view.container.querySelector(`[data-field="${name}"]`) as HTMLElement, ...view }
}

async function openRecord(fake: FakeEngine, values: Record<string, unknown>) {
  fake.insert('gear', { name: 'Scale', ...values, created_by: 'owner', updated_by: 'owner', created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z' })
  const user = userEvent.setup()
  const view = renderApp(fake)
  await user.click(await screen.findByRole('button', { name: 'Scale' }))
  await screen.findByRole('heading', { name: /Gear · #/ })
  const field = (name: string) => view.container.querySelector(`[data-field="${name}"]`) as HTMLElement
  return { user, field, ...view }
}

const sentValues = (fake: FakeEngine) => (fake.requests.filter((r) => /\/records(\/\d+)?$/.test(r.path) && r.method !== 'GET').at(-1)!.body as { values: Record<string, unknown> }).values

describe('a file field that declares what it accepts', () => {
  const accepting = (accept: string[]) => FIELDS.map((f) => (f.name === 'doc' ? ({ ...f, accept } as FieldRule) : f))

  it('offers those kinds, says them, and what is saved shows its name, type and size with only a download', async () => {
    const fake = engine(accepting(['csv', 'xlsx']))
    const { user, input, field } = await newRecord(fake)
    expect((await input('Document')).accept).toContain('.xlsx')
    const doc = within(field('doc'))
    expect(doc.getByText(/CSV, XLSX/)).toBeInTheDocument()
    expect(doc.queryByRole('button', { name: 'Take photo' })).toBeNull()
    await user.upload(await input('Document'), new File(['a,b\n1,2\n'], 'sales.csv', { type: 'text/csv' }))
    await waitFor(() => expect(doc.getByText(/Uploaded/)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText(/saved/i, { selector: '[role=status]' })
    expect((fake.tables.gear![0]!.doc as FileValue[])[0]).toMatchObject({ name: 'sales.csv', type: 'text/csv' })
  })

  it('a kind it does not declare is refused by the engine and it says so', async () => {
    const fake = engine(accepting(['csv']))
    const { input, field } = await newRecord(fake)
    fireEvent.change(await input('Document'), { target: { files: [new File(['<script>'], 'page.html', { type: 'text/html' })] } })
    await refused(field('doc'), 'file_type_mismatch')
  })

  it('with any file, an SVG or a page is never drawn: only its facts and the download', async () => {
    const fake = engine(accepting(['any']))
    const svg = await stored(fake, 'doc', new File(['<svg onload="alert(1)"/>'], 'draw\u202egvs.svg', { type: 'image/svg+xml' }))
    expect(svg.type).toBe('application/octet-stream')
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
    const { user, field } = await openRecord(fake, { doc: [svg] })
    const doc = within(field('doc'))
    expect(await doc.findByText('SVG', { selector: '.muted' })).toBeInTheDocument()
    expect(doc.getByText(/24 B/)).toBeInTheDocument()
    expect(field('doc').querySelector('img, iframe, object, embed')).toBeNull()
    expect(doc.queryByRole('button', { name: /^View/ })).toBeNull()
    await user.click(doc.getByRole('button', { name: /Save a copy/ }))
    await waitFor(() => expect(names).toEqual(['drawgvs.svg']))
  })
})

describe('upload and save', () => {
  it('several photos are uploaded, reordered, one is removed and they are saved in their order; what was removed is cancelled in the engine', async () => {
    const fake = engine()
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Photos'), [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')])
    await waitFor(() => expect(within(field('photos')).getAllByText(/Uploaded/)).toHaveLength(3))
    expect(within(field('photos')).getByText(/3 of 3/)).toBeInTheDocument()
    expect(await input('Photos')).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move earlier · c.jpg' }))
    await user.click(screen.getByRole('button', { name: 'Remove · a.jpg' }))
    await waitFor(() => expect(fake.files.cancelled).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText(/saved/i, { selector: '[role=status]' })
    const row = fake.tables.gear![0]!
    expect((row.photos as FileValue[]).map((f) => f.name)).toEqual(['c.jpg', 'b.jpg'])
    // Saving cancels nothing of what was linked.
    expect(fake.files.cancelled).toHaveLength(1)
  })

  it('saving waits for what is being uploaded, with its progress', async () => {
    const fake = engine()
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const real = fake.fetch
    ;(fake as { fetch: typeof fetch }).fetch = async (i, init) => {
      if (String(i).endsWith('/parts/2')) await gate
      return real(i, init)
    }
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Photos'), jpeg('big.jpg', 2 * 1_048_576))
    await waitFor(() => expect(within(field('photos')).getByRole('status')).toHaveTextContent('Uploading… 50%'))
    expect(within(field('photos')).getByRole('progressbar')).toHaveAttribute('value', String(1_048_576))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(fake.tables.gear ?? []).toHaveLength(0)
    release()
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
    expect((fake.tables.gear![0]!.photos as FileValue[])[0]!.name).toBe('big.jpg')
  })

  it('while saving waits for an upload that does not answer, it can be cancelled: nothing is saved', async () => {
    const fake = engine()
    const real = fake.fetch
    ;(fake as { fetch: typeof fetch }).fetch = async (i, init) => {
      if (String(i).endsWith('/parts/2')) await new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
      return real(i, init)
    }
    const { user, input, container } = await newRecord(fake)
    await user.upload(await input('Photos'), jpeg('big.jpg', 2 * 1_048_576))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Saving…' })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(container.querySelector('.record-form')).toBeNull()
    await waitFor(() => expect(fake.files.cancelled).toHaveLength(1))
    expect(fake.tables.gear ?? []).toHaveLength(0)
  })

  it('cancelling an upload halfway discards it and does not block saving', async () => {
    const fake = engine()
    const real = fake.fetch
    ;(fake as { fetch: typeof fetch }).fetch = async (i, init) => {
      if (String(i).endsWith('/parts/2')) await new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
      return real(i, init)
    }
    const { user, input } = await newRecord(fake)
    await user.upload(await input('Photos'), jpeg('big.jpg', 2 * 1_048_576))
    await user.click(await screen.findByRole('button', { name: 'Cancel upload · big.jpg' }))
    await waitFor(() => expect(fake.files.cancelled).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
    expect(sentValues(fake)).toEqual({ name: 'Scale' })
  })

  it('an upload that fails says why and is retried; while it is still there nothing is saved', async () => {
    const fake = engine()
    fake.files.full = true
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Document'), pdf('a.pdf'))
    await refused(field('doc'), 'uploads_pending_limit')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/could not be uploaded/)).toBeInTheDocument()
    expect(fake.tables.gear ?? []).toHaveLength(0)
    fake.files.full = false
    await user.click(screen.getByRole('button', { name: 'Retry · a.pdf' }))
    await within(field('doc')).findByText(/Uploaded/)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
  })

  it('an upload cut off halfway resumes from the missing part', async () => {
    const fake = engine()
    const real = fake.fetch
    let cut = true
    const parts: string[] = []
    ;(fake as { fetch: typeof fetch }).fetch = async (i, init) => {
      const part = /\/parts\/(\d+)$/.exec(String(i))?.[1]
      if (part) parts.push(part)
      if (part === '2' && cut) throw new TypeError('network')
      return real(i, init)
    }
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Photos'), jpeg('big.jpg', 2 * 1_048_576))
    await user.click(await screen.findByRole('button', { name: 'Retry · big.jpg' }, { timeout: 5000 }))
    cut = false
    await within(field('photos')).findByText(/Uploaded/)
    expect(parts.filter((p) => p === '1')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
  })

  it('the engine rejects by content, size or duration: its rule shows next to the field and retry is not offered', async () => {
    const fake = engine([FIELDS[0]!, { name: 'photos', label: 'Photos', type: 'photo', max_mb: 1 }, FIELDS[3]!, FIELDS[4]!])
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Photos'), new File(['MZ program'], 'virus.jpg', { type: 'image/jpeg' }))
    await user.upload(await input('Photos'), jpeg('huge.jpg', 1_048_577))
    await refused(field('photos'), 'file_type_mismatch')
    await refused(field('photos'), 'file_too_large')
    await user.upload(await input('Clip'), video('long.mp4', 11))
    await refused(field('clip'), 'file_too_long')
    expect(screen.queryByRole('button', { name: /^Retry/ })).toBeNull()
  })

  it('a required field without a file says so next to it', async () => {
    const fake = engine([FIELDS[0]!, { name: 'photos', label: 'Photos', type: 'photo', required: true }])
    const { user, field } = await newRecord(fake)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await within(field('photos')).findByText('required')).toBeInTheDocument()
  })

  it('more than fit are not added, and it says so', async () => {
    const fake = engine()
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Photos'), ['a', 'b', 'c', 'd'].map((n) => jpeg(`${n}.jpg`)))
    expect(await within(field('photos')).findByText(/takes 3 at most/)).toBeInTheDocument()
    await waitFor(() => expect(within(field('photos')).getAllByText(/Uploaded/)).toHaveLength(3))
  })

  it('discarding the form cancels what was uploaded without saving', async () => {
    const fake = engine()
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Photos'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await waitFor(() => expect(within(field('photos')).getAllByText(/Uploaded/)).toHaveLength(2))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(fake.files.cancelled).toHaveLength(2))
    expect(open.length).toBeGreaterThan(0)
  })

  it('a chosen video and audio declare their duration; a single file is replaced', async () => {
    const fake = engine()
    const { user, input, field } = await newRecord(fake)
    await user.upload(await input('Clip'), video('one.mp4', 3))
    await within(field('clip')).findByText(/Uploaded/)
    await user.upload(await input('Clip'), video('two.mp4', 4))
    await within(field('clip')).findByText('two.mp4')
    await within(field('clip')).findByText(/Uploaded/)
    expect(within(field('clip')).queryByText('one.mp4')).toBeNull()
    await user.upload(await input('Voice'), new File([mp4Bytes(7)], 'v.m4a', { type: 'audio/mp4' }))
    await within(field('voice')).findByText(/Uploaded/)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
    expect(fake.tables.gear![0]!.clip).toMatchObject([{ name: 'two.mp4', seconds: 4 }])
    expect(fake.tables.gear![0]!.voice).toMatchObject([{ seconds: 7, type: 'audio/mp4' }])
  })
})

describe('what is saved', () => {
  it('it is shown, marked for removal, undone and what remains is saved', async () => {
    const fake = engine()
    const photos = [await stored(fake, 'photos', jpeg('a.jpg')), await stored(fake, 'photos', jpeg('b.jpg'))]
    const { user, field, container } = await openRecord(fake, { photos })
    await waitFor(() => expect(field('photos').querySelectorAll('img.file-thumb')).toHaveLength(2))
    await user.click(screen.getByRole('button', { name: 'View · a.jpg' }))
    const viewer = await screen.findByRole('dialog', { name: 'a.jpg' })
    await within(viewer).findByRole('img', { name: 'a.jpg' })
    expect(fake.requests.some((r) => r.path.endsWith(`/files/${photos[0]!.id}`) && r.headers.get('Range') !== null)).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Remove · a.jpg' }))
    expect(within(field('photos')).getByText('Removed on save')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo · a.jpg' }))
    await user.click(screen.getByRole('button', { name: 'Remove · b.jpg' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear![0]!.photos).toMatchObject([{ name: 'a.jpg' }]))
    expect(sentValues(fake)).toEqual({ photos: [{ file: photos[0]!.id }] })
    expect(container.querySelector('.record-form')).toBeNull()
  })

  it('a single file already replaced is not undone: there would be two', async () => {
    const fake = engine()
    const doc = [await stored(fake, 'doc', pdf('old.pdf'))]
    const { user, field } = await openRecord(fake, { doc })
    await user.upload(await screen.findByLabelText('Document', { selector: 'input[type=file]' }), pdf('new.pdf'))
    await within(field('doc')).findByText(/Uploaded/)
    expect(screen.getByRole('button', { name: 'Undo · old.pdf' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remove · new.pdf' }))
    await user.click(screen.getByRole('button', { name: 'Undo · old.pdf' }))
    expect(within(field('doc')).queryByText('Removed on save')).toBeNull()
  })

  it('the image viewer hangs from body and Tab does not leave it', async () => {
    const fake = engine()
    const photos = [await stored(fake, 'photos', jpeg('a.jpg'))]
    const { user, container } = await openRecord(fake, { photos })
    await user.click(await screen.findByRole('button', { name: 'View · a.jpg' }))
    const viewer = await screen.findByRole('dialog', { name: 'a.jpg' })
    expect(viewer.parentElement).toBe(document.body)
    expect(container.contains(viewer)).toBe(false)
    for (const key of ['{Tab}', '{Tab}', '{Shift>}{Tab}{/Shift}']) {
      await user.keyboard(key)
      expect(viewer.contains(document.activeElement)).toBe(true)
    }
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the list shows the thumbnail and how many there are, without being a declared column', async () => {
    const fake = engine()
    const photos = [await stored(fake, 'photos', jpeg('a.jpg')), await stored(fake, 'photos', jpeg('b.jpg'))]
    const clip = [await stored(fake, 'clip', video('c.mp4', 5), 5)]
    fake.insert('gear', { name: 'Scale', photos, clip })
    renderApp(fake)
    const row = await screen.findByRole('row', { name: /Scale/ })
    const cell = await within(row).findByRole('img', { name: 'a.jpg, b.jpg' })
    await waitFor(() => expect(cell.querySelector('img')).not.toBeNull())
    expect(cell).toHaveTextContent('×2')
    expect(await within(row).findByRole('img', { name: 'c.mp4' })).toHaveTextContent('MP40:05')
    expect(screen.getByRole('columnheader', { name: 'Photos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Photos/ })).toBeNull()
  })

  it('a video plays from an object URL and is released on closing; a PDF is saved as a copy', async () => {
    const fake = engine()
    const clip = [await stored(fake, 'clip', video('c.mp4', 5), 5)]
    const doc = [await stored(fake, 'doc', pdf('d.pdf'))]
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect([this.download, this.href.startsWith('blob:')]).toEqual(['d.pdf', true])
    })
    const { user, field } = await openRecord(fake, { clip, doc })
    expect(within(field('doc')).queryByRole('button', { name: /^View/ })).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Play · c.mp4' }))
    const player = await within(field('clip')).findByLabelText('c.mp4')
    const url = player.getAttribute('src')!
    await user.click(within(field('clip')).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(revoked).toContain(url))
    await user.click(screen.getByRole('button', { name: 'Save a copy · d.pdf' }))
    await waitFor(() => expect(clicked).toHaveBeenCalledOnce())
  })

  it('a player that cannot says so and leaves the copy', async () => {
    const fake = engine()
    const { user, field } = await openRecord(fake, { clip: [await stored(fake, 'clip', video('c.mp4', 5), 5)] })
    await user.click(await screen.findByRole('button', { name: 'Play · c.mp4' }))
    fireEvent.error(await within(field('clip')).findByLabelText('c.mp4'))
    expect(await within(field('clip')).findByText(/could not be played/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save a copy · c.mp4' })).toBeEnabled()
  })

  it('a scan opens in 3D if it is a USDZ that fits; if not, it says so; on the computer it is neither captured nor chosen', async () => {
    const fake = engine()
    const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255)
    const name = chars('a.usdc')
    const local = [...le(0x04034b50, 4), ...le(0, 22), ...le(name.length, 2), ...le(0, 2), ...name]
    const central = [...le(0x02014b50, 4), ...le(0, 24), ...le(name.length, 2), ...le(0, 16), ...name]
    const good = new Uint8Array([...local, ...central, ...le(0x06054b50, 4), ...le(0, 4), ...le(1, 2), ...le(1, 2), ...le(central.length, 4), ...le(local.length, 4), ...le(0, 2)])
    const scan = [await stored(fake, 'scan', new File([good], 'room.usdz'))]
    const { user, field, unmount } = await openRecord(fake, { scan })
    expect(field('scan').querySelector('input[type=file]')).toBeNull()
    expect(within(field('scan')).getByText(/taken with the phone/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'View in 3D · room.usdz' }))
    expect(await within(field('scan')).findByRole('img', { name: 'room.usdz' })).toHaveAttribute('data-model', 'true')
    expect(await within(field('scan')).findByText(/Drag to rotate/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close the 3D view' }))
    unmount()

    const other = engine()
    const bad = [await stored(other, 'scan', new File(['PK garbage'], 'bad.usdz'))]
    const again = await openRecord(other, { scan: bad })
    await again.user.click(await screen.findByRole('button', { name: 'View in 3D · bad.usdz' }))
    expect(await within(again.field('scan')).findByText(/cannot be shown here/)).toBeInTheDocument()
  })

  it('lowering the field cap does not hide an already saved scan', async () => {
    const fake = engine(FIELDS.map((f) => (f.name === 'scan' ? { ...f, max_mb: 1 } : f)))
    const scan = [{ ...(await stored(fake, 'scan', new File(['PK garbage'], 'room.usdz'))), size: 5 * 1_048_576 }]
    const { user, field } = await openRecord(fake, { scan })
    await user.click(await screen.findByRole('button', { name: 'View in 3D · room.usdz' }))
    // It gets to be read (this is not a real USDZ).
    expect(await within(field('scan')).findByText(/cannot be shown here/)).toBeInTheDocument()
  })

  it('in read-only it is seen and not changed; a denied field stays reserved and the list names it', async () => {
    const fake = engine()
    const photos = [await stored(fake, 'photos', jpeg('a.jpg'))]
    fake.setDefinition('app.gear', { ...(fake.entry('app.gear').definition as object), allows: ['create'] })
    const first = await openRecord(fake, { photos })
    expect(await screen.findByRole('button', { name: 'View · a.jpg' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /^(Remove|Take photo)/ })).toBeNull()
    expect(first.container.querySelector('input[type=file]')).toBeNull()
    first.unmount()

    const other = engine()
    other.entry('app.gear').denied = ['field:app.gear.photos'] as never
    const { field } = await openRecord(other, { photos })
    expect(field('photos')).toHaveAttribute('data-withheld', 'true')
    expect(screen.queryByRole('columnheader', { name: 'Photos' })).toBeNull()
    expect(await screen.findByText(/Photos/, { selector: '.withheld-columns' })).toBeInTheDocument()
  })
})

// — fake camera and microphone —

class Track {
  stopped = false
  constructor(readonly kind: 'video' | 'audio') {}
  stop() {
    this.stopped = true
  }
  getSettings() {
    return { deviceId: `${this.kind}-1` }
  }
}
class Stream {
  constructor(readonly tracks: Track[]) {}
  getTracks = () => this.tracks
  getAudioTracks = () => this.tracks.filter((t) => t.kind === 'audio')
  getVideoTracks = () => this.tracks.filter((t) => t.kind === 'video')
}

function media(options: { refuse?: Partial<Record<'video' | 'audio', string>>; formats?: (mime: string) => boolean } = {}) {
  const tracks: Track[] = []
  const getUserMedia = vi.fn(async (want: MediaStreamConstraints) => {
    const kind = want.video ? 'video' : 'audio'
    const refused = options.refuse?.[kind]
    if (refused) throw new DOMException('no', refused)
    const track = new Track(kind)
    tracks.push(track)
    return new Stream([track])
  })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices: async () => [] } })
  vi.stubGlobal('MediaStream', Stream)
  const recorders: Recorder[] = []
  class Recorder {
    static isTypeSupported = options.formats ?? (() => true)
    state = 'inactive'
    onstart?: () => void
    onstop?: () => void
    onerror?: () => void
    ondataavailable?: (e: { data: Blob }) => void
    constructor(readonly stream: Stream, readonly options: { mimeType: string }) {
      recorders.push(this)
    }
    start() {
      this.state = 'recording'
      this.onstart?.()
    }
    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob([mp4Bytes(2)]) })
      this.onstop?.()
    }
  }
  vi.stubGlobal('MediaRecorder', Recorder)
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 800 })
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 600 })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    // It weighs according to its size: 800×600 exceeds 1 MiB and 600×450 already fits.
    const size = this.width * this.height * 3
    done(new Blob([new Uint8Array(size).map((_, i) => [0xff, 0xd8, 0xff][i] ?? 0)], { type: 'image/jpeg' }))
  })
  return { tracks, getUserMedia, recorders }
}

describe('camera and microphone', () => {
  it('takes photos with a preview, reduces them to what the field admits and turns the camera off when it fills up', async () => {
    const m = media()
    const fake = engine([FIELDS[0]!, { name: 'photos', label: 'Photos', type: 'photo', max_mb: 1, max_count: 2 }])
    const { user, field } = await newRecord(fake)
    expect(m.getUserMedia).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Take photo' }))
    const shutter = await screen.findByRole('button', { name: 'Take' })
    // Without a frame yet it does not fire.
    expect(shutter).toBeDisabled()
    const preview = screen.getByLabelText('Camera') as HTMLVideoElement
    expect(preview.srcObject).toBeInstanceOf(Stream)
    fireEvent.loadedData(preview)
    await user.click(shutter)
    await waitFor(() => expect(within(field('photos')).getAllByText(/Uploaded/)).toHaveLength(1))
    expect(m.tracks[0]!.stopped).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Take' }))
    await waitFor(() => expect(within(field('photos')).getAllByText(/Uploaded/)).toHaveLength(2))
    expect(m.tracks[0]!.stopped).toBe(true)
    expect(screen.queryByRole('button', { name: 'Take' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
    for (const p of fake.tables.gear![0]!.photos as FileValue[]) {
      expect(p.size).toBe(600 * 450 * 3)
      expect(p.name).toMatch(/^photo_\d{8}_\d{6}(_2)?\.jpg$/)
    }
  })

  it('records a video, it is reviewed, used and its duration declared; everything is turned off on stopping', async () => {
    const m = media()
    const fake = engine()
    const { user, field } = await newRecord(fake)
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    await user.click(await screen.findByRole('button', { name: 'Record video' }))
    fireEvent.loadedData(await screen.findByLabelText('Camera'))
    await user.click(await screen.findByRole('button', { name: 'Start recording' }))
    expect(m.recorders[0]!.options.mimeType).toBe('video/mp4;codecs=avc1.42E01F,mp4a.40.2')
    now.mockReturnValue(3500)
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByRole('button', { name: 'Record again' })).toBeInTheDocument()
    expect(m.tracks.every((x) => x.stopped)).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Use it' }))
    await within(field('clip')).findByText(/Uploaded/)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.gear ?? []).toHaveLength(1))
    expect(fake.tables.gear![0]!.clip).toMatchObject([{ seconds: 2.5, type: 'video/mp4' }])
  })

  it('the recording stops by itself at the field cap', async () => {
    const m = media()
    const fake = engine()
    const { user } = await newRecord(fake)
    const now = vi.spyOn(performance, 'now').mockReturnValue(0)
    await user.click(await screen.findByRole('button', { name: 'Record video' }))
    fireEvent.loadedData(await screen.findByLabelText('Camera'))
    await user.click(await screen.findByRole('button', { name: 'Start recording' }))
    now.mockReturnValue(10_300)
    expect(await screen.findByRole('button', { name: 'Use it' })).toBeInTheDocument()
    expect(m.recorders[0]!.state).toBe('inactive')
    await user.click(screen.getByRole('button', { name: 'Use it' }))
    await waitFor(() => expect(fake.requests.find((r) => r.path.endsWith('/close'))?.body).toEqual({ seconds: 10 }))
  })

  it('without a microphone the video is recorded silent, and it says so', async () => {
    const m = media({ refuse: { audio: 'NotAllowedError' } })
    const { user } = await newRecord(engine())
    await user.click(await screen.findByRole('button', { name: 'Record video' }))
    expect(await screen.findByText(/without sound/)).toBeInTheDocument()
    fireEvent.loadedData(screen.getByLabelText('Camera'))
    await user.click(screen.getByRole('button', { name: 'Start recording' }))
    expect(m.recorders[0]!.options.mimeType).toBe('video/mp4;codecs=avc1.42E01F')
  })

  it('if it can only record webm it says so, turns nothing on and lets a file be chosen', async () => {
    const m = media({ formats: (mime) => mime.includes('webm') })
    const { user, input, field } = await newRecord(engine())
    await user.click(await screen.findByRole('button', { name: 'Record video' }))
    expect(await screen.findByText(/cannot record video in a format that can be saved/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Record audio' }))
    expect(await screen.findByText(/cannot record audio in a format that can be saved/)).toBeInTheDocument()
    expect(m.getUserMedia).not.toHaveBeenCalled()
    await user.upload(await input('Clip'), video('c.mp4', 2))
    expect(await within(field('clip')).findByText(/Uploaded/)).toBeInTheDocument()
  })

  it('without permission, without a camera or busy: it says which', async () => {
    for (const [name, message] of [['NotAllowedError', /does not have permission/], ['NotFoundError', /No camera was found/], ['NotReadableError', /Another app is using/]] as const) {
      media({ refuse: { video: name } })
      const { user, unmount } = await newRecord(engine())
      await user.click((await screen.findAllByRole('button', { name: 'Take photo' }))[0]!)
      expect(await screen.findByText(message)).toBeInTheDocument()
      unmount()
      vi.restoreAllMocks()
    }
  })

  it('closing the form turns the camera off', async () => {
    const m = media()
    const { user } = await newRecord(engine())
    await user.click((await screen.findAllByRole('button', { name: 'Take photo' }))[0]!)
    await screen.findByRole('button', { name: 'Take' })
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
    })
    expect(m.tracks.every((x) => x.stopped)).toBe(true)
  })
})
