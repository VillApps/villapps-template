import { EngineError, errorFromResponse } from './errors'
import type { AiStepContext, AiStepRun } from './aiSteps'
import type { Proposal, ProposalSummary, WindowAnswer } from './ai-person'
import type { AvailableEntry, EntryLink, EntryLinkOptions } from './entries'
import type { AvailableFunction, FunctionRun, FunctionRunOptions, FunctionRunSummary } from './functions'
import { LIVE_HEADER, liveHeader, type LiveExpireReason, type LiveHold, type LiveRequest, type LiveRequestList } from './live'
import { fileNameOf, type ExportFile, type ListExport, type QueryExport, type ScreenExport } from './exports'
import { xhrUpload, type Load, type LoadInput, type LoadPreview, type LoadRejectPage, type LoadRun, type LoadRunInput, type LoadSettings, type LoadSettingsView, type LoadUpload, type LoadUploadOptions, type UploadTransport } from './loads'
import type { MapBackground } from './map'
import type { Notice, NoticeRecipient, NoticeRequest, NoticeResult } from './notices'
import { grantsOf, pendingOf, type CallerGrants } from './permissions'
import type { Production } from './production'
import { onSessionRenewed, type SessionScope, type WindowSession } from './session'
import { readEventStream, type ServerEvent } from './sse'
import type { Brand, Home, Layout, LayoutPart, LayoutParts } from './pieces'
import type { AiCall, AiCallPage, ListAiCallsParams, UndoRequest } from './undo'
import type {
  AppInfo,
  AppStatus,
  AtomEntry,
  AuditPage,
  BatchOperation,
  EngineInfo,
  ListAuditParams,
  ListRecordsParams,
  Me,
  PanelArguments,
  PanelName,
  PendingChange,
  QueryParams,
  QueryResult,
  ReadQuery,
  ReadSnapshot,
  RecordEnvelope,
  RecordPage,
  Source,
  WriteValues,
} from './types'

export interface ClientOptions {
  /** Base of the window's door (`http://127.0.0.1:<port>`). */
  door: string
  /** The session the engine gave this window. It lives only in memory. */
  token: string
  /** Language of the engine's messages (`Accept-Language`). */
  language?: string
  /** For tests with a fake engine. */
  fetch?: typeof fetch
  /** How long, in ms, it waits for the window's new session when a request fails with 401 (2000 by default; only if the session is followed). */
  renewalWaitMs?: number
  /** How the files of a load are uploaded (`XMLHttpRequest` by default, which reports progress); tests provide another. */
  upload?: UploadTransport
}

export interface SaveOptions {
  /** The AI proposal that the person is saving (only the app's page sends it). */
  proposal?: string
  /** Only when creating: the `Idempotency-Key` (a UUID v4) with which a retry does not create another record (capability `creations`). */
  key?: string
  /** The live-capture request that this save fulfills (capability `live-capture`). */
  live?: LiveHold
}

const enc = encodeURIComponent
const saveHeaders = (options: SaveOptions): Record<string, string> => ({
  ...(options.proposal ? { 'VillApps-Proposal': options.proposal } : {}),
  ...(options.key ? { 'Idempotency-Key': options.key } : {}),
  ...(options.live ? { [LIVE_HEADER]: liveHeader(options.live) } : {}),
})

/** The JSON of an answer. If it was announced as JSON and cannot be read, it was cut on the way: the same as no answer. */
async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T
  } catch (error) {
    const { name } = error as { name?: string }
    if (name === 'AbortError') throw error
    if (name !== 'SyntaxError' || response.headers.get('Content-Type')?.includes('json')) throw new EngineError(0, 'unreachable', 'La respuesta del motor llegó cortada.')
    throw new EngineError(response.status, 'unexpected_response', 'El motor contestó algo que no es JSON.')
  }
}

const paging = ({ limit, cursor }: { limit?: number; cursor?: string }): string => {
  const query = new URLSearchParams()
  if (limit !== undefined) query.set('limit', String(limit))
  if (cursor) query.set('cursor', cursor)
  return query.size > 0 ? `?${query.toString()}` : ''
}

/**
 * Typed client of the engine window's door (contract v1). Each method is an operation of the contract;
 * an engine error comes out as `EngineError` with its code, message and details (file, field, rule).
 */
export class EngineClient {
  private doorUrl: string
  private token: string
  private language: string | undefined
  private readonly fetchImpl: typeof fetch
  private readonly renewalWaitMs: number
  private readonly upload: UploadTransport
  /** Increases with each new session: a request knows which one it left with and whether there is already another. */
  private generation = 0
  private following = false
  private readonly renewalListeners = new Set<() => void>()

  constructor(options: ClientOptions) {
    this.doorUrl = options.door.replace(/\/+$/, '')
    this.token = options.token
    this.language = options.language
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
    this.renewalWaitMs = options.renewalWaitMs ?? 2000
    this.upload = options.upload ?? xhrUpload
  }

  /** The door of the current session. */
  get door(): string {
    return this.doorUrl
  }

  /** Changes the session for every request that leaves from here on, and notifies whoever listens (the changes stream reopens). */
  setSession(session: { door?: string; token: string }): void {
    if (session.door) this.doorUrl = session.door.replace(/\/+$/, '')
    this.token = session.token
    this.generation += 1
    for (const listener of [...this.renewalListeners]) listener()
  }

  /** Whoever wants to learn of a new session (e.g. the changes stream, which must reopen with it). Returns how to stop listening. */
  onSessionChange(listener: () => void): () => void {
    this.renewalListeners.add(listener)
    return () => this.renewalListeners.delete(listener)
  }

  /**
   * Takes the new session that the window announces (`window.__VILLAPPS_SESSION__` and the `villapps:session` event) for
   * every later request, without reloading the page. From here on, a request that fails with 401 because the window
   * withdrew the old session waits for the new one (a moment) and is retried once with it. Returns how to stop following it.
   */
  followSession(options: { app?: string; scope?: SessionScope } = {}): () => void {
    this.following = true
    const stop = onSessionRenewed((session: WindowSession) => this.setSession(session), options)
    return () => {
      stop()
      this.following = false
    }
  }

  setLanguage(language: string | undefined): void {
    this.language = language
  }

  private headers(extra?: Record<string, string>, json = false): Record<string, string> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}`, ...extra }
    if (this.language) headers['Accept-Language'] = this.language
    if (json) headers['Content-Type'] = 'application/json'
    return headers
  }

  private async fetchOnce(method: string, path: string, body?: unknown, extra?: Record<string, string>, signal?: AbortSignal, keepalive = false): Promise<Response> {
    // The bytes of a file go as they are (with the `Content-Type` that `extra` carries); everything else, as JSON.
    const raw = body instanceof Uint8Array
    try {
      return await this.fetchImpl(`${this.doorUrl}${path}`, {
        method,
        headers: this.headers(extra, body !== undefined && !raw),
        body: body === undefined ? undefined : raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
        signal,
        ...(keepalive ? { keepalive } : {}),
      })
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') throw error
      throw new EngineError(0, 'unreachable', 'No se pudo hablar con el motor.')
    }
  }

  /** Waits for a new session to arrive, up to `renewalWaitMs`; `true` if it arrived. */
  private waitForRenewal(signal?: AbortSignal): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const done = (value: boolean) => {
        clearTimeout(timer)
        this.renewalListeners.delete(onRenewed)
        signal?.removeEventListener('abort', onAbort)
        resolve(value)
      }
      const onRenewed = () => done(true)
      const onAbort = () => {
        clearTimeout(timer)
        this.renewalListeners.delete(onRenewed)
        reject(new DOMException('aborted', 'AbortError'))
      }
      const timer = setTimeout(() => done(false), this.renewalWaitMs)
      this.renewalListeners.add(onRenewed)
      if (signal?.aborted) onAbort()
      else signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  private send(method: string, path: string, body?: unknown, extra?: Record<string, string>, signal?: AbortSignal, accept: number[] = [], keepalive = false): Promise<Response> {
    return this.sendWith(() => this.fetchOnce(method, path, body, extra, signal, keepalive), signal, accept)
  }

  private async sendWith(once: () => Promise<Response>, signal?: AbortSignal, accept: number[] = []): Promise<Response> {
    const used = this.generation
    let response = await once()
    if (response.status === 401 && this.following) {
      // The window withdrew the session the request left with: if there is already another (or it arrives right away), it is retried once with it.
      const renewed = this.generation !== used || (await this.waitForRenewal(signal))
      if (renewed) {
        void response.body?.cancel().catch(() => {})
        response = await once()
      }
    }
    if (!response.ok && !accept.includes(response.status)) throw await errorFromResponse(response)
    return response
  }

  /**
   * A request to the engine's door with the current session (and its retry upon renewal): the response as it is, or the
   * `EngineError`. Used by the SDK modules that are not JSON round-trips (files, devices); `accept` are the
   * error statuses that the caller handles on its own; `keepalive`, so it goes out even if the page is closing.
   */
  request(method: string, path: string, options: { body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; accept?: number[]; keepalive?: boolean } = {}): Promise<Response> {
    return this.send(method, path, options.body, options.headers, options.signal, options.accept, options.keepalive)
  }

  private async json<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>, options: { signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
    const response = await this.send(method, path, body, extra, options.signal, [], options.keepalive)
    return readJson<T>(response)
  }

  // — engine and apps —
  getEngine(signal?: AbortSignal): Promise<EngineInfo> {
    return this.json('GET', '/v1', undefined, undefined, { signal })
  }

  async listApps(signal?: AbortSignal): Promise<AppInfo[]> {
    return (await this.json<{ apps: AppInfo[] }>('GET', '/v1/apps', undefined, undefined, { signal })).apps
  }

  // — atoms and state —
  async listAtoms(app: string, kind?: AtomEntry['kind'], signal?: AbortSignal): Promise<AtomEntry[]> {
    const query = kind ? `?kind=${enc(kind)}` : ''
    return (await this.json<{ atoms: AtomEntry[] }>('GET', `/v1/apps/${enc(app)}/atoms${query}`, undefined, undefined, { signal })).atoms
  }

  getStatus(app: string, signal?: AbortSignal): Promise<AppStatus> {
    return this.json('GET', `/v1/apps/${enc(app)}/status`, undefined, undefined, { signal })
  }

  // — records —
  listRecords(app: string, screen: string, params: ListRecordsParams = {}): Promise<RecordPage> {
    const query = new URLSearchParams()
    if (params.search) query.set('search', params.search)
    if (params.filter && params.filter.length > 0) query.set('filter', JSON.stringify(params.filter))
    if (params.order) query.set('order', params.order)
    if (params.limit !== undefined) query.set('limit', String(params.limit))
    if (params.cursor) query.set('cursor', params.cursor)
    if (params.near) query.set('near', JSON.stringify(params.near))
    if (params.detail) query.set('detail', JSON.stringify(params.detail))
    if (params.today) query.set('today', params.today)
    const suffix = query.size > 0 ? `?${query.toString()}` : ''
    return this.json('GET', `/v1/apps/${enc(app)}/screens/${enc(screen)}/records${suffix}`)
  }

  /** The home page's shortcuts and each screen's pending items (capability `screen-pieces`); `today`, the caller's day. */
  getHome(app: string, today?: string): Promise<Home> {
    return this.json('GET', `/v1/apps/${enc(app)}/home${today ? `?today=${today}` : ''}`)
  }

  /** The layout in force for the detail view and the list of a capture screen (the owner's wins). */
  getLayout(app: string, screen: string): Promise<Layout> {
    return this.json('GET', `/v1/apps/${enc(app)}/screens/${enc(screen)}/layout`)
  }

  /** Saves the owner's layout; the part that is not sent stays as it is. */
  setLayout(app: string, screen: string, parts: LayoutParts): Promise<Layout> {
    return this.json('PUT', `/v1/apps/${enc(app)}/screens/${enc(screen)}/layout`, parts)
  }

  /** Removes the owner's layout (one part or both): the one the file declares returns. */
  resetLayout(app: string, screen: string, part?: LayoutPart): Promise<Layout> {
    return this.json('DELETE', `/v1/apps/${enc(app)}/screens/${enc(screen)}/layout${part ? `?part=${part}` : ''}`)
  }

  /** The brand in force for the app. The owner's is set on an engine screen, never from the page. */
  getBrand(app: string): Promise<Brand> {
    return this.json('GET', `/v1/apps/${enc(app)}/brand`)
  }

  /** The bytes of the logo in force. */
  async getBrandLogo(app: string): Promise<ArrayBuffer> {
    return (await this.send('GET', `/v1/apps/${enc(app)}/brand/logo`)).arrayBuffer()
  }

  /** The map background in force for a `location` field. It is read every time one is shown: the owner can change or turn it off. */
  getMap(app: string): Promise<MapBackground> {
    return this.json('GET', `/v1/apps/${enc(app)}/map`)
  }

  /** The person accepted the provider the notice named; if it is no longer the one in force, `409` (rule `map_provider_changed`) and nothing is saved. */
  acceptMap(app: string, host: string): Promise<MapBackground> {
    return this.json('POST', `/v1/apps/${enc(app)}/map/accept`, { host })
  }

  getRecord(app: string, screen: string, id: number): Promise<RecordEnvelope> {
    return this.json('GET', `/v1/apps/${enc(app)}/screens/${enc(screen)}/records/${id}`)
  }

  /** Creates a record; with `options.proposal`, it is that of an AI proposal that the person saves (`VillApps-Proposal`); with `options.live`, it fulfills a live-capture request. */
  createRecord(app: string, screen: string, values: WriteValues, options: SaveOptions = {}): Promise<RecordEnvelope> {
    return this.json('POST', `/v1/apps/${enc(app)}/screens/${enc(screen)}/records`, { values }, saveHeaders(options))
  }

  updateRecord(app: string, screen: string, id: number, values: WriteValues, expectUpdatedAt?: string, options: SaveOptions = {}): Promise<RecordEnvelope> {
    const body: { values: WriteValues; expect_updated_at?: string } = { values }
    if (expectUpdatedAt) body.expect_updated_at = expectUpdatedAt
    return this.json('PATCH', `/v1/apps/${enc(app)}/screens/${enc(screen)}/records/${id}`, body, saveHeaders({ proposal: options.proposal, live: options.live }))
  }

  async deleteRecord(app: string, screen: string, id: number, expectUpdatedAt?: string): Promise<{ id: number }> {
    const query = expectUpdatedAt ? `?expect_updated_at=${enc(expectUpdatedAt)}` : ''
    const out = await this.json<{ deleted: { id: number } }>('DELETE', `/v1/apps/${enc(app)}/screens/${enc(screen)}/records/${id}${query}`)
    return out.deleted
  }

  async runBatch(app: string, operations: BatchOperation[]): Promise<Array<{ op: string; screen: string; id: number; updated_at?: string }>> {
    const out = await this.json<{ results: Array<{ op: string; screen: string; id: number; updated_at?: string }> }>(
      'POST',
      `/v1/apps/${enc(app)}/batch`,
      { operations },
    )
    return out.results
  }

  /**
   * What is to be printed: the records (from 1 to `print_max_records` of `app/limits.json`, 500 by default), in the requested order and as seen by whoever uses the page. If the
   * screen asks for it to be noted (`keeping.log`), the engine leaves one entry per record before answering; if one cannot be
   * seen, it delivers none. Whoever prints draws what this returns and nothing more. The AI cannot call it.
   */
  async printRecords(app: string, screen: string, records: number[]): Promise<RecordEnvelope[]> {
    return (await this.json<{ records: RecordEnvelope[] }>('POST', `/v1/apps/${enc(app)}/screens/${enc(screen)}/prints`, { records })).records
  }

  // — queries —
  /** Runs a query (atom `query`) with the AI's permission; its parameters are given by name. */
  runQuery(app: string, query: string, params?: QueryParams): Promise<QueryResult> {
    return this.json('POST', `/v1/apps/${enc(app)}/queries/${enc(query)}/run`, params && Object.keys(params).length > 0 ? { params } : undefined)
  }

  // — AI steps —
  /**
   * Runs an AI step (atom `ai-step`): the engine asks the AI chosen for steps for an answer with the shape of
   * its `output` and returns it. If it did not answer, it throws the `EngineError` with the rule (see `aiStepRule`).
   */
  runAiStep<O = Record<string, unknown>>(app: string, step: string, input?: Record<string, unknown>, context?: AiStepContext): Promise<AiStepRun<O>> {
    const body: { input?: Record<string, unknown>; context?: AiStepContext } = {}
    if (input && Object.keys(input).length > 0) body.input = input
    if (context && Object.keys(context).length > 0) body.context = context
    return this.json('POST', `/v1/apps/${enc(app)}/ai-steps/${enc(step)}/runs`, body)
  }

  // — actions with code —
  /** The actions with code that the caller can run, with the buttons of their lists (only approved and granted ones). */
  async listAvailableFunctions(app: string): Promise<AvailableFunction[]> {
    return (await this.json<{ functions: AvailableFunction[] }>('GET', `/v1/apps/${enc(app)}/functions/available`)).functions
  }

  /** Starts a run of an approved action (`202`: queued or running); read it with `getFunctionRun` until it finishes. */
  runFunction(app: string, id: string, options: FunctionRunOptions = {}): Promise<FunctionRun> {
    const body: FunctionRunOptions = {}
    if (options.input !== undefined) body.input = options.input
    if (options.selection) body.selection = options.selection
    return this.json('POST', `/v1/apps/${enc(app)}/functions/${enc(id)}/runs`, body)
  }

  /** A run with its progress, log and result or named error. */
  getFunctionRun(app: string, id: string, run: number): Promise<FunctionRun> {
    return this.json('GET', `/v1/apps/${enc(app)}/functions/${enc(id)}/runs/${run}`)
  }

  /** Cancels a run (if queued, it leaves the queue; if running, the code is told to stop). */
  cancelFunctionRun(app: string, id: string, run: number): Promise<FunctionRun> {
    return this.json('POST', `/v1/apps/${enc(app)}/functions/${enc(id)}/runs/${run}/cancel`)
  }

  /** The latest runs of an action (up to 200), newest first, without log or result. */
  async listFunctionRuns(app: string, id: string): Promise<FunctionRunSummary[]> {
    return (await this.json<{ runs: FunctionRunSummary[] }>('GET', `/v1/apps/${enc(app)}/functions/${enc(id)}/runs`)).runs
  }

  // — entries from the internet —
  /** The form entries for which the caller can create links (empty if this engine cannot open them). */
  async listAvailableEntries(app: string): Promise<AvailableEntry[]> {
    return (await this.json<{ entries: AvailableEntry[] }>('GET', `/v1/apps/${enc(app)}/entries/available`)).entries
  }

  /** Creates a link of an entry and returns it with its address (`url`). */
  createEntryLink(app: string, entry: string, options: EntryLinkOptions = {}): Promise<EntryLink> {
    return this.json('POST', `/v1/apps/${enc(app)}/entries/${enc(entry)}/links`, options)
  }

  /** The links of an entry (or only those of one record), newest first: the owner sees all of them; everyone else, their own. */
  async listEntryLinks(app: string, entry: string, record?: number): Promise<EntryLink[]> {
    const suffix = record !== undefined ? `?record=${record}` : ''
    return (await this.json<{ links: EntryLink[] }>('GET', `/v1/apps/${enc(app)}/entries/${enc(entry)}/links${suffix}`)).links
  }

  /** Revokes a link and returns it as it ended up. */
  revokeEntryLink(app: string, link: string): Promise<EntryLink> {
    return this.json('DELETE', `/v1/apps/${enc(app)}/entry-links/${enc(link)}`)
  }

  // — notices —
  /** The recent notices of the caller (from the screens and records they see), newest first. */
  async listNotices(app: string, limit?: number): Promise<Notice[]> {
    const suffix = limit !== undefined ? `?limit=${limit}` : ''
    return (await this.json<{ notices: Notice[] }>('GET', `/v1/apps/${enc(app)}/notices${suffix}`)).notices
  }

  /** Notifies by hand about a record whoever the caller chooses among those who see it (`owner`, `person:<account>`). */
  async sendNotice(app: string, request: NoticeRequest): Promise<NoticeResult[]> {
    return (await this.json<{ results: NoticeResult[] }>('POST', `/v1/apps/${enc(app)}/notices`, request)).results
  }

  /** Who can be notified about a record: those who see it, excluding the caller and the AI. */
  async listNoticeRecipients(app: string, screen: string, record: number): Promise<NoticeRecipient[]> {
    const query = new URLSearchParams({ screen, record: String(record) })
    return (await this.json<{ recipients: NoticeRecipient[] }>('GET', `/v1/apps/${enc(app)}/notices/recipients?${query.toString()}`)).recipients
  }

  /**
   * Opens the caller's notices stream (`GET …/notices/stream`), read with `fetch`. With `after`, the notices
   * saved after that id arrive first. Delivers the events until the stream closes or `signal` is aborted.
   */
  async *streamNotices(
    app: string,
    options: { after?: number | null; signal?: AbortSignal; onOpen?: () => void } = {},
  ): AsyncGenerator<ServerEvent> {
    const suffix = options.after !== undefined && options.after !== null ? `?after=${options.after}` : ''
    const response = await this.send('GET', `/v1/apps/${enc(app)}/notices/stream${suffix}`, undefined, { Accept: 'text/event-stream' }, options.signal)
    if (!response.body) throw new EngineError(response.status, 'unexpected_response', 'El flujo de avisos no trae cuerpo.')
    options.onOpen?.()
    yield* readEventStream(response.body)
  }

  /**
   * Runs several queries in a single snapshot of the database (never mixes states). If any fails, the whole
   * read fails and the error carries in `details[].index` which one it was. With the `etag` of an identical previous read, it returns
   * `null` if nothing changed (304).
   */
  async readSnapshot(app: string, queries: ReadQuery[], options: { etag?: string; signal?: AbortSignal } = {}): Promise<ReadSnapshot | null> {
    const extra = options.etag ? { 'If-None-Match': options.etag } : undefined
    const body = { queries: queries.map((q) => (q.params && Object.keys(q.params).length > 0 ? { id: q.id, params: q.params } : { id: q.id })) }
    const response = await this.send('POST', `/v1/apps/${enc(app)}/read`, body, extra, options.signal, [304])
    if (response.status === 304) return null
    const parsed = await readJson<ReadSnapshot>(response)
    if (!Array.isArray(parsed.results) || parsed.results.length !== queries.length) {
      throw new EngineError(response.status, 'unexpected_response', 'La lectura no trae un resultado por consulta.')
    }
    return { etag: parsed.etag ?? response.headers.get('ETag') ?? '', results: parsed.results }
  }

  // — export —
  /** What this page can get out of a screen: whether it has `export`, in which formats and which queries. */
  getScreenExport(app: string, screen: string): Promise<ScreenExport> {
    return this.json('GET', `/v1/apps/${enc(app)}/screens/${enc(screen)}/export`)
  }

  private async exportFile(path: string, body: ListExport | QueryExport): Promise<ExportFile> {
    const response = await this.send('POST', path, body)
    const rows = Number(response.headers.get('VillApps-Rows') ?? NaN)
    if (!Number.isInteger(rows)) throw new EngineError(response.status, 'unexpected_response', 'La exportación no dice cuántas filas lleva.')
    return { blob: await response.blob(), name: fileNameOf(response.headers.get('Content-Disposition')) ?? `export.${body.format}`, rows }
  }

  /** The file with all the rows of a list that the caller sees, with that search, filter and order. */
  exportList(app: string, screen: string, body: ListExport): Promise<ExportFile> {
    return this.exportFile(`/v1/apps/${enc(app)}/screens/${enc(screen)}/export`, body)
  }

  /** The file with all the rows of a query, from a custom-view screen that names it in its `exports`. */
  exportQuery(app: string, query: string, body: QueryExport): Promise<ExportFile> {
    return this.exportFile(`/v1/apps/${enc(app)}/queries/${enc(query)}/export`, body)
  }

  // — loads —
  private loadPath(app: string, load: string, rest = ''): string {
    return `/v1/apps/${enc(app)}/loads/${enc(load)}${rest}`
  }

  /** The loads granted to the caller, with their file, their state and their last run. */
  async listLoads(app: string): Promise<Load[]> {
    return (await this.json<{ loads: Load[] }>('GET', `/v1/apps/${enc(app)}/loads`)).loads
  }

  /** Uploads a file for a load, as it is and with progress; the engine does not read it yet. */
  async uploadLoadFile(app: string, load: string, file: Blob, name: string, options: LoadUploadOptions = {}): Promise<LoadUpload> {
    const path = this.loadPath(app, load, `/uploads?name=${enc(name)}`)
    const once = () => this.upload(`${this.doorUrl}${path}`, this.headers({ 'Content-Type': 'application/octet-stream' }), file, options)
    const response = await this.sendWith(once, options.signal)
    return (await response.json()) as LoadUpload
  }

  async deleteLoadUpload(app: string, load: string, upload: string): Promise<void> {
    await this.send('DELETE', this.loadPath(app, load, `/uploads/${enc(upload)}`))
  }

  /** Tests a load without writing anything: 20 converted rows, their rejections and the format suggestions. */
  previewLoad(app: string, load: string, input: LoadInput = {}): Promise<LoadPreview> {
    return this.json('POST', this.loadPath(app, load, '/preview'), input)
  }

  /** Starts a run (`202`); it is read with `getLoadRun` until it waits or finishes. */
  runLoad(app: string, load: string, input: LoadRunInput = {}): Promise<LoadRun> {
    return this.json('POST', this.loadPath(app, load, '/runs'), input)
  }

  listLoadRuns(app: string, load: string, options: { limit?: number; cursor?: string } = {}): Promise<{ runs: LoadRun[]; next_cursor: string | null }> {
    return this.json('GET', this.loadPath(app, load, `/runs${paging(options)}`))
  }

  getLoadRun(app: string, load: string, run: number): Promise<LoadRun> {
    return this.json('GET', this.loadPath(app, load, `/runs/${run}`))
  }

  /** The rows that a run did not let in (`listLoadRejects`), by pages. */
  listLoadBadRows(app: string, load: string, run: number, options: { limit?: number; cursor?: string } = {}): Promise<LoadRejectPage> {
    return this.json('GET', this.loadPath(app, load, `/runs/${run}/rejects${paging(options)}`))
  }

  /** The settings of this machine for a load (owner and administrators). */
  getLoadSettings(app: string, load: string): Promise<LoadSettingsView> {
    return this.json('GET', this.loadPath(app, load, '/settings'))
  }

  /** Saves them whole; an empty object removes them. */
  setLoadSettings(app: string, load: string, settings: LoadSettings): Promise<LoadSettingsView> {
    return this.json('PUT', this.loadPath(app, load, '/settings'), settings)
  }

  // — external sources —
  /** The external sources that the caller can see, with their state (without keys). Connecting them belongs to the owner, in VillApps. */
  async listSources(app: string): Promise<Source[]> {
    return (await this.json<{ sources: Source[] }>('GET', `/v1/apps/${enc(app)}/sources`)).sources
  }

  // — who the caller is —
  /**
   * Who runs the page (`GET …/me`): the group, the person (their account and name, or `null` without an account), the AI
   * client when the call comes from the connector, the door (`local` or `network`) and where it came in through. It returns nothing secret.
   */
  me(app: string): Promise<Me> {
    return this.json('GET', `/v1/apps/${enc(app)}/me`)
  }

  // — log and engine screens —
  /** The write log, most recent first; `group`, `screen`, `record` and `since` filter and `cursor` paginates. */
  async listAudit(app: string, params: ListAuditParams = {}): Promise<AuditPage> {
    const query = new URLSearchParams()
    if (params.screen) query.set('screen', params.screen)
    if (params.record !== undefined) query.set('record', String(params.record))
    if (params.group) query.set('group', params.group)
    if (params.person) query.set('person', params.person)
    if (params.client) query.set('client', params.client)
    if (params.action) query.set('action', params.action)
    if (params.since) query.set('since', params.since)
    if (params.limit !== undefined) query.set('limit', String(params.limit))
    if (params.cursor) query.set('cursor', params.cursor)
    const suffix = query.size > 0 ? `?${query.toString()}` : ''
    return this.json('GET', `/v1/apps/${enc(app)}/audit${suffix}`)
  }

  /**
   * Asks the engine to open one of its screens (permissions, changes to confirm or full record). The page
   * only asks: the person decides there, and this call returns nothing more than `opened`. The arguments are those of each
   * screen (`PanelArguments`); the page has no other route than this one to grant, confirm or see what was denied.
   */
  async openPanel<P extends PanelName>(app: string, panel: P, ...args: {} extends PanelArguments[P] ? [args?: PanelArguments[P]] : [args: PanelArguments[P]]): Promise<boolean> {
    const out = await this.json<{ opened: boolean }>('POST', `/v1/apps/${enc(app)}/panels/${panel}/open`, args[0] ?? {})
    return out.opened
  }

  /** Tells the engine whether the menu is reduced to icons in this window (capability `window-menu`); it goes out even if the window is closing. */
  async setWindowMenu(app: string, collapsed: boolean): Promise<void> {
    await this.json('PUT', `/v1/apps/${enc(app)}/window/menu`, { collapsed }, undefined, { keepalive: true })
  }

  /**
   * What was granted to the caller (the AI, and with it the page): which atoms it can use and which fields and
   * actions were denied to it, read from the engine's atoms (`GET …/atoms`). It only reads; granting belongs to the person.
   */
  async readGrants(app: string): Promise<CallerGrants> {
    return grantsOf(await this.listAtoms(app))
  }

  /** The changes waiting for the person (`GET …/status`): what is lost and how many values, with their copy already saved. */
  async listPendingChanges(app: string): Promise<PendingChange[]> {
    return pendingOf(await this.getStatus(app))
  }

  // — the AI's calls and what it asked to undo (undo.yaml; undoing belongs to the person, on an engine screen) —
  /** The AI's calls, newest first, with their writes, whether they were saved from a proposal and whether they were undone. */
  listAiCalls(app: string, params: ListAiCallsParams = {}): Promise<AiCallPage> {
    const query = new URLSearchParams()
    if (params.screen) query.set('screen', params.screen)
    if (params.record !== undefined) query.set('record', String(params.record))
    if (params.limit !== undefined) query.set('limit', String(params.limit))
    if (params.cursor) query.set('cursor', params.cursor)
    const suffix = query.size > 0 ? `?${query.toString()}` : ''
    return this.json('GET', `/v1/apps/${enc(app)}/ai-calls${suffix}`)
  }

  /** An AI call with all the writes that the caller can see. */
  getAiCall(app: string, call: string): Promise<AiCall> {
    return this.json('GET', `/v1/apps/${enc(app)}/ai-calls/${enc(call)}`)
  }

  /** What the AI asked to undo: first what is pending, then what was last decided. Confirming belongs to the person. */
  async listUndoRequests(app: string): Promise<UndoRequest[]> {
    return (await this.json<{ requests: UndoRequest[] }>('GET', `/v1/apps/${enc(app)}/undo-requests`)).requests
  }

  // — production (app-state.yaml; changing mode belongs to the person, on an engine screen) —
  /** The app's mode, its snapshot, the files that differ from it and the request to go back to works that is waiting for the person. */
  getProduction(app: string): Promise<Production> {
    return this.json('GET', `/v1/apps/${enc(app)}/production`)
  }

  // — the AI with the person (undo.yaml) —
  /** The AI proposals waiting for the person, in order of arrival and without their values. */
  async listProposals(app: string): Promise<ProposalSummary[]> {
    return (await this.json<{ proposals: ProposalSummary[] }>('GET', `/v1/apps/${enc(app)}/proposals`)).proposals
  }

  /** A proposal with its values, to fill in the form. It does not remove it: it ends when saved or discarded. */
  async getProposal(app: string, proposal: string): Promise<Proposal> {
    return (await this.json<{ proposal: Proposal }>('GET', `/v1/apps/${enc(app)}/proposals/${enc(proposal)}`)).proposal
  }

  async discardProposal(app: string, proposal: string): Promise<string> {
    return (await this.json<{ discarded: string }>('DELETE', `/v1/apps/${enc(app)}/proposals/${enc(proposal)}`)).discarded
  }

  /** Opens the commands stream for the window (`GET …/window/commands`), read with `fetch` like the changes one. */
  async *streamWindowCommands(app: string, options: { signal?: AbortSignal; onOpen?: () => void } = {}): AsyncGenerator<ServerEvent> {
    const response = await this.send('GET', `/v1/apps/${enc(app)}/window/commands`, undefined, { Accept: 'text/event-stream' }, options.signal)
    if (!response.body) throw new EngineError(response.status, 'unexpected_response', 'El flujo de órdenes no trae cuerpo.')
    options.onOpen?.()
    yield* readEventStream(response.body)
  }

  /** Answers a command, only once; one that is no longer awaited is `404 not_found` (rule `command_unknown`). */
  async answerWindowCommand(app: string, command: string, answer: WindowAnswer): Promise<void> {
    await this.json('POST', `/v1/apps/${enc(app)}/window/commands/${enc(command)}/answer`, answer)
  }

  // — live capture (live.yaml) —
  /** What whoever uses the page can attend to now; asking keeps what `holder` already took. */
  listLiveRequests(app: string, options: { holder: string; screen?: string; signal?: AbortSignal }): Promise<LiveRequestList> {
    const query = new URLSearchParams({ holder: options.holder })
    if (options.screen) query.set('screen', options.screen)
    return this.json('GET', `/v1/apps/${enc(app)}/live-requests?${query.toString()}`, undefined, undefined, { signal: options.signal })
  }

  private liveAction(app: string, id: string, action: string, body: { holder: string; reason?: LiveExpireReason }, options?: { keepalive?: boolean }): Promise<LiveRequest> {
    return this.json('POST', `/v1/apps/${enc(app)}/live-requests/${enc(id)}/${action}`, body, undefined, options)
  }

  /** Takes it: the first one wins (`409`, rule `live_request_taken`). */
  takeLiveRequest(app: string, id: string, holder: string): Promise<LiveRequest> {
    return this.liveAction(app, id, 'take', { holder })
  }

  /** Releases it: it goes back to waiting. `keepalive`: it goes out even if the page is closing. */
  releaseLiveRequest(app: string, id: string, holder: string, options?: { keepalive?: boolean }): Promise<LiveRequest> {
    return this.liveAction(app, id, 'release', { holder }, options)
  }

  declineLiveRequest(app: string, id: string, holder: string): Promise<LiveRequest> {
    return this.liveAction(app, id, 'decline', { holder })
  }

  /** Says why what it already took cannot be attended to. */
  expireLiveRequest(app: string, id: string, holder: string, reason: LiveExpireReason): Promise<LiveRequest> {
    return this.liveAction(app, id, 'expire', { holder, reason })
  }

  // — changes stream —
  /**
   * Opens the changes stream (`GET …/changes`), read with `fetch`. Delivers the events until the stream
   * closes or `signal` is aborted. `lastEventId` resumes after that `seq`.
   */
  async *streamChanges(
    app: string,
    options: { lastEventId?: string | null; signal?: AbortSignal; onOpen?: () => void } = {},
  ): AsyncGenerator<ServerEvent> {
    const extra: Record<string, string> = { Accept: 'text/event-stream' }
    if (options.lastEventId) extra['Last-Event-ID'] = options.lastEventId
    const response = await this.send('GET', `/v1/apps/${enc(app)}/changes`, undefined, extra, options.signal)
    if (!response.body) throw new EngineError(response.status, 'unexpected_response', 'El flujo de cambios no trae cuerpo.')
    options.onOpen?.()
    yield* readEventStream(response.body)
  }
}
