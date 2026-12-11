import { createContext } from 'react'
import { EngineError, FileUpload, fileRule, keepFiles, uploadEntry, type EngineClient, type FileEntry, type FileValue } from '../../../sdk'

// The files of an open form: what each field already had, what is being uploaded, and their order. It lives in the
// form (not in the editor): on save the uploads are awaited, and if the form is discarded they are cancelled in the engine.

export type Piece =
  /** A file the record already has; `removed`: it is dropped on save. */
  | { kind: 'kept'; key: string; file: FileValue; removed: boolean }
  | NewPiece

export interface NewPiece {
  kind: 'new'
  key: string
  name: string
  content: Blob
  seconds: number | null
  upload: FileUpload
  state: 'sending' | 'failed' | 'done'
  /** Bytes the engine already has. */
  sent: number
  /** Why it failed and whether trying again can help (no, if the engine rejected the file). */
  problem: { message: string; rule: string | null; retry: boolean } | null
}

/** What is needed to upload a file to a field. */
export interface NewFile {
  name: string
  content: Blob
  /** The duration of a video or audio. */
  seconds?: number
}

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === 'AbortError'

/** The files of a field, in the order they are saved. */
export class FieldFiles {
  private pieces: Piece[]
  private listeners = new Set<() => void>()
  private count = 0

  constructor(
    private form: FormFiles,
    private field: string,
    original: FileValue[],
  ) {
    this.pieces = original.map((file) => ({ kind: 'kept', key: file.id, file, removed: false }))
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  snapshot = (): Piece[] => this.pieces

  private set(pieces: Piece[]): void {
    this.pieces = pieces
    for (const listener of this.listeners) listener()
  }

  private change(key: string, values: Partial<NewPiece>): void {
    this.set(this.pieces.map((p) => (p.kind === 'new' && p.key === key ? { ...p, ...values } : p)))
  }

  private fresh(): NewPiece[] {
    return this.pieces.filter((p) => p.kind === 'new')
  }

  /** What is saved: what stays and what is already uploaded, in order. */
  entries(): FileEntry[] {
    return this.pieces.flatMap((p) => (p.kind === 'kept' ? (p.removed ? [] : keepFiles([p.file])) : p.state === 'done' ? [uploadEntry({ id: p.upload.id! })] : []))
  }

  /** How many files the field will have. */
  live(): number {
    return this.pieces.filter((p) => p.kind === 'new' || !p.removed).length
  }

  /** Starts uploading a file at the end, or in place of all the existing ones. */
  add(file: NewFile, replace: boolean): void {
    if (replace) for (const p of this.pieces) this.remove(p.key)
    const key = `new-${++this.count}`
    const upload = this.form.upload(this.field, file, (sent) => this.change(key, { sent }))
    this.set([...this.pieces, { kind: 'new', key, name: file.name, content: file.content, seconds: file.seconds ?? null, upload, state: 'sending', sent: 0, problem: null }])
    void this.run(key, upload)
  }

  /** Resumes an upload that failed, from the part that was missing. */
  retry(key: string): void {
    const piece = this.fresh().find((p) => p.key === key)
    if (!piece || piece.state !== 'failed') return
    this.change(key, { state: 'sending', problem: null })
    void this.run(key, piece.upload)
  }

  private async run(key: string, upload: FileUpload): Promise<void> {
    try {
      await upload.start()
      this.change(key, { state: 'done', sent: upload.source.content.size })
    } catch (error) {
      if (isAbort(error)) return
      const rejected = error instanceof EngineError && error.status === 422
      this.change(key, { state: 'failed', problem: { message: error instanceof Error ? error.message : String(error), rule: fileRule(error), retry: !rejected } })
    }
  }

  /** Removes a file: a saved one, on save; a new one, right away (it is cancelled in the engine). */
  remove(key: string): void {
    const piece = this.pieces.find((p) => p.key === key)
    if (!piece) return
    if (piece.kind === 'kept') this.set(this.pieces.map((p) => (p === piece ? { ...piece, removed: true } : p)))
    else {
      this.set(this.pieces.filter((p) => p !== piece))
      this.form.cancel(piece.upload)
    }
  }

  restore(key: string): void {
    this.set(this.pieces.map((p) => (p.kind === 'kept' && p.key === key ? { ...p, removed: false } : p)))
  }

  /** Swaps a file's place with the one before (`-1`) or the one after (`1`). */
  move(key: string, step: -1 | 1): void {
    const from = this.pieces.findIndex((p) => p.key === key)
    const to = from + step
    if (from < 0 || to < 0 || to >= this.pieces.length) return
    const next = [...this.pieces]
    ;[next[from], next[to]] = [next[to]!, next[from]!]
    this.set(next)
  }

  /** Waits for what is being uploaded. */
  async settled(): Promise<void> {
    for (let sending = this.fresh().filter((p) => p.state === 'sending'); sending.length > 0; sending = this.fresh().filter((p) => p.state === 'sending')) {
      await Promise.all(sending.map((p) => p.upload.start().catch(() => {})))
    }
  }

  /** Did any upload fail and is it still there? */
  failed(): boolean {
    return this.fresh().some((p) => p.state === 'failed')
  }

  /** Lets go of everything new without cancelling it in the engine: it already belongs to a record. */
  forget(): NewPiece[] {
    const fresh = this.fresh()
    this.set(this.pieces.filter((p) => p.kind === 'kept'))
    return fresh
  }
}

export class FormFiles {
  private fields = new Map<string, FieldFiles>()
  private saving: Promise<unknown> | null = null
  private waits = new Set<Promise<void>>()
  private discards = 0

  constructor(
    private client: EngineClient,
    private app: string,
    private screen: string | undefined,
  ) {}

  /** The files of a field; the first time, those the record already had. */
  field(name: string, original: FileValue[]): FieldFiles {
    let files = this.fields.get(name)
    if (!files) {
      files = new FieldFiles(this, name, original)
      this.fields.set(name, files)
    }
    return files
  }

  upload(field: string, file: NewFile, onSent: (sent: number) => void): FileUpload {
    if (this.screen === undefined) throw new Error('Sin pantalla no hay a qué subir.')
    return new FileUpload(this.client, this.app, { screen: this.screen, field, ...file }, { onProgress: (p) => onSent(p.sent) })
  }

  /** Cancels an upload. If the engine does not answer, it discards it on its own after 24 h; if it already belongs to a record, it keeps it. */
  cancel(upload: FileUpload): void {
    void upload.cancel().catch(() => {})
  }

  /** Something that will add a file and has not finished yet (reading how long it lasts): saving waits for it too. */
  waitFor(work: Promise<void>): void {
    const held = work.finally(() => this.waits.delete(held))
    this.waits.add(held)
  }

  /** Leaves a field as it was (a step the person skipped): drops what is new and keeps what is saved. */
  clear(field: string): void {
    const files = this.fields.get(field)
    for (const piece of files?.snapshot() ?? []) if (piece.kind === 'new') files!.remove(piece.key)
    else files!.restore(piece.key)
  }

  /** Waits for the uploads in progress: `ready`, `failed` if any failed, `discarded` if the form was closed in the meantime. */
  async settle(): Promise<'ready' | 'failed' | 'discarded'> {
    const before = this.discards
    while (this.waits.size > 0) await Promise.all(this.waits)
    await Promise.all([...this.fields.values()].map((f) => f.settled()))
    if (before !== this.discards) return 'discarded'
    return [...this.fields.values()].some((f) => f.failed()) ? 'failed' : 'ready'
  }

  /** The names of the files a field will have, in order. */
  names(field: string): string[] {
    return (this.fields.get(field)?.snapshot() ?? []).flatMap((p) => (p.kind === 'new' ? [p.name] : p.removed ? [] : [p.file.name]))
  }

  /** The value of each field with files. */
  values(): Record<string, FileEntry[]> {
    return Object.fromEntries([...this.fields].map(([name, files]) => [name, files.entries()]))
  }

  /** Saves: what was uploaded is not cancelled in the meantime and, once saved, it belongs to the record. */
  async save<T>(write: () => Promise<T>): Promise<T> {
    const saving = write()
    this.saving = saving
    try {
      const out = await saving
      for (const files of this.fields.values()) files.forget()
      return out
    } finally {
      this.saving = null
    }
  }

  /** The form was closed: cancels what was uploaded and not saved. */
  discard(): void {
    this.discards += 1
    const drop = () => {
      for (const files of this.fields.values()) for (const piece of files.forget()) this.cancel(piece.upload)
    }
    if (this.saving) void this.saving.then(drop, drop)
    else drop()
  }
}

/** The files of the form the editor is in. */
export const FormFilesContext = createContext<FormFiles | null>(null)
