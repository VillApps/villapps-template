import { BASE_FIELD_TYPES, EngineClient, type Load, type LoadInput, type LoadPreview, type LoadReject, type LoadRun, type LoadSettings, type ListExport, type QueryExport, type UploadTransport, localDay, MAP_CAPABILITY, PIECES_CAPABILITY, WINDOW_MENU_CAPABILITY, type Brand, type DetailOf, type LayoutPart, type LayoutParts, type Near, type Notice, type NoticeRecipient, type NoticeRequest, type WindowSession, type AtomEntry, type AtomRef, type AuditEntry, type ChangeEvent, type Diagnostic, type EngineInfo, type ErrorCode, type FieldRule, type Me, type PanelName, type PendingChange, type QueryParams, type ResultColumn, type ScreenDefinition, type LicenseStatus } from '../sdk'
import { checkCode, isFileFieldType, nfcText, parseDeviceValue, parseLink, parseLocation, parseReading, type FileEntry, type FileValue } from '../sdk'
import { FakeDevices, FakeFiles } from './fake-files-devices'
import { FakeAiPerson } from './fake-ai-person'
import { FakeLive } from './fake-live'
import { FakeMap } from './fake-map'
import type { EntryLink, EntryLinkOptions, EntryLinkState, EntryRejectionReason } from '../sdk'
import { atomEntry, defaultAtoms } from './fixtures'
import { accessesOf, layoutOf, layoutProblems, NO_BRAND, type OwnerLayout } from './fake-layout'
import { joinsOf, matchesValidity, nearRows, pendingFilter, type FakeCondition } from './fake-pieces'

type Row = Record<string, unknown> & { id: number }
type Json = Record<string, unknown>

export interface RecordedRequest {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
  headers: Headers
}

const INFO: EngineInfo = {
  api: { major: 1, minor: 0, supported_majors: [1] },
  engine: { version: '0.0.0-fake' },
  capabilities: ['records', 'batch', 'queries', 'read', 'changes', 'audit', 'panels', 'files', 'devices', 'field-types-2', 'creations', PIECES_CAPABILITY, 'exports', 'loads', 'sources', 'blueprint', 'messages-panel'],
  field_types: [...BASE_FIELD_TYPES],
  limits: {
    min_refetch_ms: 250,
    heartbeat_s: 15,
    query_timeout_ms: 5000,
    query_max_rows: 10000,
    query_max_bytes: 8388608,
    read_max_queries: 32,
    batch_max_operations: 100,
    list_max_limit: 500,
  },
  test_mode: true,
}

/** A query of the fake engine: what the engine records when registering it and what it answers when running it. */
export interface FakeQuery {
  id: string
  /** The tables it reads (`tables_read`). */
  tablesRead: string[]
  columns: ResultColumn[]
  params?: Array<{ name: string; type: 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime'; required?: boolean; default?: string | number | boolean }>
  /** The fields (`field:<screen>.<field>`) it reads: if any was denied to the caller, the query answers `denied_columns`. */
  reads?: string[]
  /** The rows, with the parameters already resolved (missing ones get their default value). */
  run: (params: Record<string, string | number | boolean | null>, fake: FakeEngine) => unknown[][]
}

/**
 * A fixed answer of an AI step in the fake engine: what it answered (`output`, with the step's shape) or the
 * rule with which it did not respond (`ai_client_not_signed_in`, `ai_step_daily_limit`, `ai_step_answer_invalid`…).
 */
export type FakeAiAnswer = { output: Record<string, unknown> } | { rule: string; message?: string }

/** An AI step as its file (`app/ai-steps/<name>.json`, `ai-step.schema.json`): it is used to check the input and the shape of the answer. */
export interface FakeAiStepDefinition {
  kind?: string
  id: string
  title?: unknown
  instructions?: string
  input?: Array<{ name: string; type: string; required?: boolean; default?: unknown; screen?: string }>
  output: { fields: Record<string, { type: string; list?: boolean; required?: boolean; options?: string[]; description?: string }> }
  attempts?: number
  timeout_seconds?: number
}

/** A run that reached the fake engine: the step, its input and context, and how it ended. */
export interface FakeAiStepRun {
  step: string
  input: Record<string, unknown>
  context: { process?: string; record?: string } | undefined
  status: 'answered' | 'failed' | 'denied'
  rule: string | null
}

/** A button in a screen's list that runs an action: its text (or per language) and how many records it selects. */
export interface FakeFunctionButton {
  screen: string
  label: unknown
  /** `none`, `one` or `many` (any text, so that what `function.json` says can be passed as is; another value throws). */
  selection: 'none' | 'one' | 'many' | (string & {})
}

/** An action with code as its file (`app/functions/<name>/function.json`): what the test needs to exercise it. */
export interface FakeFunctionDefinition {
  title: unknown
  description?: unknown
  /** The shape of the input (bounded JSON Schema from `function.schema.json`); input that does not fit is rejected before running. */
  input?: Record<string, unknown>
  buttons?: FakeFunctionButton[]
  /** The approval state (`approved` by default). An action that is not approved is neither offered nor run: `function_not_approved`. */
  state?: 'approved' | 'pending_approval' | 'missing_secrets' | 'revoked' | 'invalid'
}

/** The selection with which a list button runs: the screen and the ids the person chose. */
export interface FakeFunctionSelection {
  screen: string
  ids: number[]
}

/** What the action's code returns (its `result`), or what it throws. */
export type FakeFunctionAnswer = unknown
export type FakeFunctionAnswerer = (input: unknown, selection: FakeFunctionSelection | null) => FakeFunctionAnswer | Promise<FakeFunctionAnswer>

/** How the fake run goes: the progress updates it shows and how it ends badly, if it does. */
export interface FakeFunctionPlan {
  /** One progress update (`ctx.progress`) per read of the run, in order; after them the run ends. */
  progress?: unknown[]
  /** Ending badly: the named error that the code throws (`failed`) or the reason for an interruption (`interrupted`). */
  fail?: { name?: string; message?: string } | { interrupted: 'deadline' | 'cancelled' | 'restart' | 'no_sandbox' }
}

/** Every run that reached the fake engine. */
export interface FakeFunctionRun {
  id: number
  function: string
  input: unknown
  selection: FakeFunctionSelection | null
  state: 'queued' | 'running' | 'done' | 'failed' | 'interrupted'
  reason: string | null
}

/** A load of the fake engine: what its atom says. `pattern` is the name of the file it would read from `app/data/`. */
export interface FakeLoadDefinition {
  id: string
  title?: string
  description?: string
  screen: string
  mode: 'replace' | 'accumulate'
  key?: string[]
  pattern?: string
}

/** A named problem of a test or of a load run (`load_header_missing`, `load_counts_changed`…). */
export interface FakeLoadProblem {
  rule: string
  message?: string
  field?: string
  options?: string[]
}

/** What a fake load answers. */
export interface FakeLoadAnswer {
  /** The file in `app/data/` (none by default). */
  file?: Load['file']
  /** Whether the run waits for the person's confirmation. */
  confirms?: boolean
  /** What is missing to run it. */
  missing?: Load['missing']
  preview?: Partial<LoadPreview> | FakeLoadProblem | ((input: LoadInput) => Partial<LoadPreview> | FakeLoadProblem)
  /** The steps of a run: what changes on each read; the last one stays. By default it ends in `done`. */
  run?: Array<Partial<LoadRun>>
  rejects?: LoadReject[]
  /** The error with which it does not start. */
  runProblem?: FakeLoadProblem
  declared?: LoadSettings
}

/** An entry from the internet as its file (`app/entries/<name>.json`, `entry.schema.json`). */
export interface FakeEntryDefinition {
  title: unknown
  description?: unknown
  /** `form` or `hook` (any text, so that the file can be passed as is; another value throws). */
  mode: 'form' | 'hook' | (string & {})
  screen: string
  /** `create` (default) or `update`. */
  writes?: 'create' | 'update' | (string & {})
  fields?: string[]
  values?: Record<string, string>
  expires?: string
  uses?: number
  limit_per_hour?: number
}

/** What happened with something sent through a link (`submitEntry`): the record written, or the reason for the rejection. */
export type FakeEntryOutcome = { id: number } | { rejected: EntryRejectionReason }

/** So that a fake query fails the way the engine would. */
export class FakeQueryError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly rule: string,
    message: string,
    readonly atom?: string,
  ) {
    super(message)
  }
}

/**
 * A fake engine for the template's tests: it speaks the window's contract v1 door in memory
 * (atoms, state, records with validation, change stream and engine screens). It only exists in tests;
 * the real rules are validated by the engine, this only knows enough to exercise the interface.
 */
export class FakeEngine {
  readonly door = 'http://127.0.0.1:41000'
  /** The window's current session; `renewSession` changes it and retires the previous one. */
  token = 'fake-session'
  readonly appId = 'my_app'
  atoms: AtomEntry[] = defaultAtoms()
  diagnostics: Diagnostic[] = []
  /** The system's license; `null`, a free app (the state does not carry it). `setLicense` changes it and notifies. */
  license: LicenseStatus | null = null
  tables: Record<string, Row[]> = { notes: [], tags: [], secret: [] }
  requests: RecordedRequest[] = []
  /** How many change streams someone opened (and with which `Last-Event-ID` and session). */
  streams: Array<{ lastEventId: string | null; token: string }> = []
  /** When `true`, writing a record publishes the change notice by itself, as the engine does on confirming. */
  autoNotify = true
  /** The minimum interval between re-reads that `GET /v1` announces (`limits.min_refetch_ms`). */
  minRefetchMs = 250
  /** The row cap of a query (`limits.query_max_rows`): the rows beyond it are cut and the response says `truncated`. */
  queryMaxRows = 10_000
  /** Records printed together (`print_max_records`). */
  printMaxRecords = 500
  /** What the app declares in `app/limits.json`, as `GET …/status` tells the page. */
  statusLimits: { read_max_queries?: number; list_max_limit?: number; load_max_bytes?: number; report_max_rows?: number } = {}
  /** Every `read` call that arrived: the ids of the queries it asked for, in order. */
  reads: Array<Array<{ id: string; params?: QueryParams }>> = []
  /** Every `queries/{id}/run` call that arrived. */
  runs: Array<{ id: string; params?: QueryParams }> = []
  /** The log (the most recent at the end); every write through the window's door leaves its entry as the person. */
  auditLog: AuditEntry[] = []
  /** Every `GET …/audit` call that arrived, with its parameters. */
  audits: Array<Record<string, string>> = []
  /** While it has a value, the log answers that error (to test that the view fails on its own). */
  /** What `GET …/me` answers: by default, the owner person through the page. */
  me: Me = { app: 'my_app', door: 'local', via: 'app_page', group: 'owner', person: null, client: null, account_linked: false }
  /** While it has a value, the log cannot be written: printing from a screen that records it answers 500. */
  readLogDown = false
  /** What was withdrawn (`keeping.delete`): its row remains, but nobody in the app sees it. */
  retired: Record<string, Row[]> = {}
  /** Every print that arrived (`POST …/prints`): the screen and the records requested. */
  prints: Array<{ screen: string; records: number[] }> = []
  auditFailure: { status: number; code: ErrorCode; message: string } | null = null
  /** The changes waiting for the person (`GET …/status`); they are added with `addPendingChange` and resolved as the engine would. */
  pendingChanges: PendingChange[] = []
  /** Every time the page asked the engine to open one of its screens, with what it sent. */
  panels: Array<{ panel: PanelName; args: Record<string, unknown> }> = []
  /** While it has a value, opening an engine screen answers that error. */
  panelFailure: { status: number; code: ErrorCode; message: string } | null = null
  /** While true, opening an engine screen answers `opened: false` (the engine took the request but showed nothing). */
  panelNotOpened = false
  /** Every AI step run that arrived (`answerAiStep` gives its fixed answers). */
  aiStepRuns: FakeAiStepRun[] = []
  /** Every run of an action with code that arrived (`defineFunction` and `answerFunction` prepare them). */
  functionRuns: FakeFunctionRun[] = []
  /** What this engine announces in `GET /v1`; removing a capability is being an engine that does not bring it. */
  capabilities: string[] = [...INFO.capabilities]
  /** What the page told the engine about its menu (`setWindowMenu`, capability `window-menu`), in order. */
  windowMenus: boolean[] = []
  windowMenuFails = false
  /** The creations made with `Idempotency-Key` and the record each one left. */
  creations = new Map<string, number>()
  private lastInserted = 0
  /** While it has a value, `GET …/home` answers that error. */
  homeFailure: { status: number; code: ErrorCode; message: string } | null = null
  /** The screens whose pending counts cannot be computed (`count: null`). */
  uncounted = new Set<string>()
  /** What the owner arranged for each screen, whether the caller can arrange and the error with which the whole route answers. */
  ownerLayouts: Record<string, OwnerLayout> = {}
  canArrange = true
  layoutFailure: { status: number; code: ErrorCode; message: string } | null = null
  /** The current brand and the bytes of its logo; the test changes them, as the owner does in an engine screen. */
  brand: Brand = NO_BRAND
  brandLogo: Uint8Array | null = null
  brandFailure: { status: number; code: ErrorCode; message: string } | null = null
  /** The caller's day in the read in progress (`today`). */
  private today = localDay()
  private functionDefs = new Map<string, FakeFunctionDefinition>()
  private functionAnswers = new Map<string, { answer: FakeFunctionAnswer; plan: FakeFunctionPlan }>()
  private functionState = new Map<number, { pending: unknown[]; progress: unknown; result: unknown; error: { name: string; message: string } | null; log: string[] }>()
  /** The entry links, the oldest first (the page creates them; `submitEntry` simulates a submission through one). */
  entryLinks: EntryLink[] = []
  /** Whether this engine can open links: in server mode and with an account (otherwise, creating one is `409`). */
  entryHost = { server_mode: true, account: true }
  /** While it has a value, creating a link answers that error (for example `service_rejected`). */
  entryFailure: { status: number; code: ErrorCode; rule: string; message: string } | null = null
  private entryDefs = new Map<string, FakeEntryDefinition>()
  /** What arrived through each link, written or not: each submission uses up one use. */
  private entryReceived = new Map<string, number>()
  private aiAnswers = new Map<string, { answers: FakeAiAnswer[] | ((input: Record<string, unknown>, n: number) => FakeAiAnswer); used: number }>()
  private queries = new Map<string, FakeQuery>()
  private denialRules = new Map<string, string>()
  private renewals = 0
  private nextId: Record<string, number> = {}
  private seq = 0
  private controllers = new Set<ReadableStreamDefaultController<Uint8Array>>()
  /** The caller's notices (the oldest first); `addNotice` adds one and sends it to the open notice streams. */
  noticeList: Notice[] = []
  /** Who can be notified about a record (`GET …/notices/recipients`); a manual notice to anyone else answers `unknown`. */
  noticeRecipients: NoticeRecipient[] = []
  /** Every manual notice that arrived (`POST …/notices`), as the page sent it. */
  sentNotices: NoticeRequest[] = []
  /** Every notice stream that was opened, with its `after`. */
  noticeStreams: Array<{ after: string | null }> = []
  private noticeControllers = new Set<ReadableStreamDefaultController<Uint8Array>>()
  private encoder = new TextEncoder()
  /** The uploads and files of the records. */
  readonly files: FakeFiles = new FakeFiles((...a) => this.error(...a), (...a) => this.json(...a), (s, f) => this.fieldRule(s, f))
  /** The devices of this machine and their location. */
  readonly devices: FakeDevices = new FakeDevices((...a) => this.error(...a), (...a) => this.json(...a), (s, f) => this.fieldRule(s, f))
  /** The AI's calls and proposals, the orders for the window and the app's mode. `undo`, `ai-with-person` and `production` are announced in the test that uses them. */
  readonly ai = new FakeAiPerson()
  /** The live capture. */
  readonly live = new FakeLive()
  /** The map background of the `location` fields. `map` is announced in the test that uses it: without it, the field mounts no map. */
  readonly map = new FakeMap((...a) => this.error(...a), (...a) => this.json(...a))

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url)
    const headers = new Headers(init?.headers)
    const request: RecordedRequest = {
      method: (init?.method ?? 'GET').toUpperCase(),
      path: url.pathname,
      query: url.searchParams,
      body: init?.body instanceof Uint8Array ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined,
      headers,
    }
    this.requests.push(request)
    if (headers.get('Authorization') !== `Bearer ${this.token}`) return this.error(401, 'unauthenticated', 'Missing or wrong session.')
    return this.route(request, init?.signal ?? undefined)
  }

  constructor() {
    this.defineQuery({
      id: 'app.notes_by_status',
      tablesRead: ['notes'],
      columns: [
        { name: 'status', type: 'text' },
        { name: 'total', type: 'integer' },
      ],
      params: [{ name: 'min_priority', type: 'integer', default: 0 }],
      run: (params, fake) => {
        const counts = new Map<string, number>()
        for (const row of fake.tables.notes ?? []) {
          if (Number(row.priority ?? 0) < Number(params.min_priority)) continue
          const status = String(row.status ?? 'open')
          counts.set(status, (counts.get(status) ?? 0) + 1)
        }
        return [...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([status, total]) => [status, total])
      },
    })
    this.defineQuery({
      id: 'app.tag_names',
      tablesRead: ['tags'],
      columns: [{ name: 'name', type: 'text' }],
      run: (_params, fake) => (fake.tables.tags ?? []).map((row) => [row.name ?? null]),
    })
  }

  /** Registers a query: the atom (with its columns and tables read, as the engine records it) and how it is answered. */
  defineQuery(query: FakeQuery): void {
    this.queries.set(query.id, query)
    const definition = {
      kind: 'query',
      id: query.id,
      title: query.id,
      sql: 'select 1',
      ...(query.params ? { params: query.params } : {}),
    }
    const entry = atomEntry({
      kind: 'query',
      id: query.id,
      ref: `query:${query.id}` as AtomEntry['ref'],
      file: `app/queries/${query.id.split('.')[1]}.json`,
      definition: definition as never,
      query: { columns: query.columns, tables_read: query.tablesRead },
    })
    this.atoms = [...this.atoms.filter((a) => a.id !== query.id), entry]
  }

  /**
   * The fixed answers of an AI step, without AI or engine. `step` is the step as its file (it registers it,
   * like `defineAiStep`) or the id of one already registered. `answers`: a list (from 1 to 50) that is used up in order, one per
   * attempt, and whose last one is repeated when it runs out (like the engine's test AI), or a function from the input (and
   * the attempt number) to the answer. Like the engine: the input is checked (`unknown_field`, `param_missing`,
   * `param_type`, `400`, no run); an answer with `output` is checked against the step's shape (decimals
   * come out as text, an optional field that did not come as `null`) and, if it does not fit, it is asked again up to its
   * `attempts` and then fails with `ai_step_answer_invalid` (`422`, the pointer in `field`); one with `rule` makes
   * the run fail: `denied` is `403`, `ai_step_timeout` `504` and the others `409`. A step without fixed answers fails with
   * `ai_client_not_chosen`, like an engine with no AI chosen; one denied with `deny('ai-step:<id>')`, with `denied`; one that
   * does not exist is `404`. The input's records are not read (in the log they go as their id). Each run is left in
   * `aiStepRuns` and in the log (`ai_step`).
   */
  answerAiStep(
    step: string | FakeAiStepDefinition,
    answers: FakeAiAnswer[] | ((input: Record<string, unknown>, n: number) => FakeAiAnswer),
  ): void {
    if (Array.isArray(answers) && (answers.length < 1 || answers.length > 50)) {
      throw new Error('FakeEngine.answerAiStep: from 1 to 50 answers, as the engine test AI takes.')
    }
    if (typeof step !== 'string') this.defineAiStep(step)
    this.aiAnswers.set(typeof step === 'string' ? step : step.id, { answers, used: 0 })
  }

  /** Registers an AI step (its atom, granted), as the engine would see it on reading its file. */
  defineAiStep(definition: FakeAiStepDefinition): void {
    const entry = atomEntry({
      kind: 'ai-step',
      id: definition.id,
      ref: `ai-step:${definition.id}` as AtomEntry['ref'],
      file: `app/ai-steps/${definition.id.split('.')[1]}.json`,
      definition: { kind: 'ai-step', ...definition } as never,
    })
    this.atoms = [...this.atoms.filter((a) => a.id !== definition.id || a.kind !== 'ai-step'), entry]
  }

  /**
   * Registers an action with code (its `function` atom, granted and approved), as the engine would see it on reading
   * `app/functions/<name>/function.json`. Its buttons come out in `GET …/functions/available` (only if it is approved and
   * granted) and it is what a screen's list draws. `id` is `app.<name>`.
   */
  defineFunction(id: string, definition: FakeFunctionDefinition): void {
    for (const b of definition.buttons ?? []) {
      if (!['none', 'one', 'many'].includes(b.selection)) throw new Error(`FakeEngine.defineFunction: selection "${b.selection}" is not none, one or many.`)
    }
    this.functionDefs.set(id, definition)
    const entry = atomEntry({
      kind: 'function',
      id,
      ref: `function:${id}` as AtomEntry['ref'],
      file: `app/functions/${id.split('.')[1]}/function.json`,
      definition: { kind: 'function', id, title: definition.title, description: definition.description, input: definition.input, triggers: definition.buttons ? { buttons: definition.buttons } : undefined } as never,
    })
    this.atoms = [...this.atoms.filter((a) => a.id !== id || a.kind !== 'function'), entry]
  }

  /**
   * What an action's code returns, without running code or engine: a fixed value or a function of
   * `(input, selection)` (it may throw an error: the run fails with its name). `plan.progress` gives one progress update per
   * read of the run before it ends and `plan.fail` makes it end badly. Like the engine: the input is
   * checked against the declared `input` (`400`, `function_input_invalid`, the pointer in `field`; no run), a
   * selection from a screen with no button for the action is `400` (`unknown_reference`), an action denied with
   * `deny('function:<id>')` is `403` (`denied`), an unapproved one `409` (`function_not_approved`) and one that does not exist
   * `404`. Without a fixed answer, the run ends `done` with `null`. Each run is left in `functionRuns`.
   */
  answerFunction(id: string, answer: FakeFunctionAnswerer, plan?: FakeFunctionPlan): void
  answerFunction(id: string, answer: FakeFunctionAnswer, plan?: FakeFunctionPlan): void
  answerFunction(id: string, answer: FakeFunctionAnswer, plan: FakeFunctionPlan = {}): void {
    this.functionAnswers.set(id, { answer, plan })
  }

  /**
   * Registers an entry from the internet (its `entry` atom, granted), as the engine would see it on reading
   * `app/entries/<name>.json`; its screen must already be in `atoms`. Throws if the engine would reject it: a field
   * that does not exist or of a type that is not admitted, or a required one that is missing.
   */
  defineEntry(id: string, definition: FakeEntryDefinition): void {
    const bad = (why: string) => new Error(`FakeEngine.defineEntry: ${id} ${why}`)
    if (definition.mode !== 'form' && definition.mode !== 'hook') throw bad(`has mode "${definition.mode}", not form or hook.`)
    const writes = definition.writes ?? 'create'
    if (writes !== 'create' && !(writes === 'update' && definition.mode === 'form')) throw bad(`cannot have writes "${writes}".`)
    const screen = this.atoms.find((a) => a.kind === 'screen' && a.id === definition.screen)?.definition as unknown as ScreenDefinition | undefined
    if (!screen?.table) throw bad(`names "${definition.screen}", which is not a capture screen (unknown_reference).`)
    const allows = (screen as { allows?: string[] }).allows
    const action = writes === 'create' ? 'create' : 'edit'
    if (allows && !allows.includes(action)) throw bad(`names a screen that does not allow ${action} (unknown_reference).`)
    if (definition.mode === 'hook' && definition.uses !== undefined) throw bad('is a hook and cannot have uses.')
    const names = entryFields(definition)
    if (names.length === 0) throw bad('declares no field.')
    for (const name of names) {
      const field = (screen.fields ?? []).find((f) => f.name === name)
      if (!field) throw bad(`names the field "${name}", which does not exist (unknown_reference).`)
      if (!ENTRY_FIELD_TYPES.has(field.type)) throw bad(`names the field "${name}", of type ${field.type} (entry_field_not_allowed).`)
    }
    const missing = writes === 'create' ? (screen.fields ?? []).find((f) => f.required && f.default === undefined && !names.includes(f.name)) : undefined
    if (missing) throw bad(`leaves out the required field "${missing.name}" (entry_missing_required).`)
    this.entryDefs.set(id, definition)
    const entry = atomEntry({
      kind: 'entry',
      id,
      ref: `entry:${id}` as AtomEntry['ref'],
      file: `app/entries/${id.split('.')[1]}.json`,
      definition: { kind: 'entry', ...definition, id } as never,
    })
    this.atoms = [...this.atoms.filter((a) => a.id !== id || a.kind !== 'entry'), entry]
  }

  /**
   * Someone submits `values` through a link, without browser or server: it is written as `entry:<entry>` (or in the link's
   * record) and is left in the log with the `entry` route, or it is rejected for its reason and the link counts it. Like the engine:
   * the link must be usable, the fields must be the declared ones and the values, valid; each submission uses up one use.
   */
  submitEntry(link: string, values: Record<string, unknown>): FakeEntryOutcome {
    const found = this.entryLinks.find((l) => l.id === link)
    if (!found) throw new Error(`FakeEngine.submitEntry: there is no link ${link}.`)
    const def = this.entryDefs.get(found.entry)!
    const reject = (reason: EntryRejectionReason): FakeEntryOutcome => {
      found.rejected += 1
      found.last_rejection = reason
      found.last_rejection_at = new Date().toISOString()
      return { rejected: reason }
    }
    const state = this.entryLinkState(found)
    if (state === 'revoked' || state === 'expired' || state === 'used') return reject(state)
    this.entryReceived.set(found.id, (this.entryReceived.get(found.id) ?? 0) + 1)
    const declared = entryFields(def)
    if (Object.keys(values).some((name) => !declared.includes(name))) return reject('unknown_field')
    const screen = this.atoms.find((a) => a.kind === 'screen' && a.id === def.screen)!.definition as unknown as ScreenDefinition
    const table = screen.table!
    const row = found.record === null ? undefined : (this.tables[table] ?? []).find((r) => r.id === found.record)
    if (found.record !== null && !row) return reject('record_missing')
    if (row && this.refuseFrozen(this.entry(def.screen), screen, row)) return reject('record_frozen')
    if (this.validate(screen, values, found.record !== null).length > 0) return reject('invalid_value')
    const by = `entry:${found.entry}`
    const now = new Date().toISOString()
    let id: number
    if (row) {
      for (const [k, v] of Object.entries(values)) {
        if (v === null || v === '') delete row[k]
        else row[k] = v
      }
      row.updated_at = now
      row.updated_by = by
      id = row.id
    } else {
      const fresh: Json = {}
      for (const field of screen.fields ?? []) {
        const v = field.name in values ? values[field.name] : field.default
        if (v !== undefined && v !== null && v !== '') fresh[field.name] = v
      }
      id = this.insert(table, { ...fresh, created_by: by, updated_by: by, created_at: now, updated_at: now }).id
    }
    found.written += 1
    found.last_written_at = now
    this.addAudit({
      actor: { group: 'entry', via: 'entry', door: 'network', entry: found.entry },
      screen: def.screen,
      action: row ? 'update' : 'create',
      record: id,
      after: values as never,
    })
    return { id }
  }

  /** The link expires now. */
  expireEntryLink(link: string): void {
    const found = this.entryLinks.find((l) => l.id === link)
    if (found) found.expires_at = new Date(0).toISOString()
  }

  client(language?: string): EngineClient {
    return new EngineClient({ door: this.door, token: this.token, language, fetch: this.fetch, upload: this.uploadTransport })
  }

  // — data —
  insert(table: string, values: Json): Row {
    const row = { id: (this.nextId[table] = (this.nextId[table] ?? 0) + 1), ...values } as Row
    row.created_at ??= '2026-11-22T10:00:00.000000Z'
    row.updated_at ??= '2026-11-22T10:00:00.000000Z'
    row.created_by ??= 'owner'
    row.updated_by ??= 'owner'
    ;(this.tables[table] ??= []).push(row)
    return row
  }

  /** When each record was frozen: the row of a screen with `keeping` whose field ended up in a value that freezes. */
  private frozenAt = new WeakMap<Row, string>()

  private seal(screen: ScreenDefinition, row: Row): void {
    const freeze = screen.keeping?.freeze
    if (freeze && !this.frozenAt.has(row) && freeze.values.includes(String(row[freeze.field]))) this.frozenAt.set(row, '2026-11-22T11:00:00.000000Z')
  }

  /** The record as the engine delivers it: with `keeping` beside it if it is frozen. */
  private envelope(entry: AtomEntry, screen: ScreenDefinition, row: Row): Json {
    this.seal(screen, row)
    const denied = this.deniedFields(entry)
    const frozen = this.frozenAt.get(row)
    const years = screen.keeping?.retain?.years
    return {
      record: this.read(screen, row, denied),
      denied_fields: denied,
      ...(frozen ? { keeping: { frozen_at: frozen, retain_until: years ? frozen.replace(/^\d{4}/, (y) => String(Number(y) + years)) : null } } : {}),
    }
  }

  private refuseFrozen(entry: AtomEntry, screen: ScreenDefinition, row: Row): Response | null {
    this.seal(screen, row)
    if (!this.frozenAt.has(row)) return null
    const message = 'This record is frozen: it is not edited, reopened or deleted anymore. To correct it, add another that points at it.'
    return this.error(409, 'conflict', message, [{ rule: 'record_frozen', atom: entry.ref, message }])
  }

  private remove(entry: AtomEntry, screen: ScreenDefinition, table: string, row: Row): Response {
    const refused = this.refuseAction(entry, 'delete') ?? this.refuseFrozen(entry, screen, row)
    if (refused) return refused
    this.tables[table] = this.tables[table]!.filter((x) => x.id !== row.id)
    if (screen.keeping?.delete === 'retire') (this.retired[table] ??= []).push(row)
    this.personWrote(entry.id, screen.keeping?.delete === 'retire' ? 'retire' : 'delete', row.id)
    return this.json(200, { deleted: { id: row.id } })
  }

  private printed(entry: AtomEntry, screen: ScreenDefinition, table: string, records: number[]): Response {
    if (records.length < 1 || records.length > this.printMaxRecords) return this.error(400, 'bad_request', `From 1 to ${this.printMaxRecords} records.`)
    this.prints.push({ screen: entry.id, records })
    const rows = records.map((id) => (this.tables[table] ?? []).find((x) => x.id === id))
    const missing = rows.findIndex((r) => r === undefined)
    if (missing >= 0) return this.error(404, 'not_found', `No record ${records[missing]}.`)
    if (screen.keeping?.log?.includes('print')) {
      const message = 'The print could not be noted, so nothing was delivered.'
      if (this.readLogDown) return this.error(500, 'internal_error', message, [{ rule: 'read_log_unavailable', message }])
      for (const id of records) this.personWrote(entry.id, 'print', id)
    }
    return this.json(200, { records: rows.map((row) => this.envelope(entry, screen, row!)) })
  }

  screen(id: string): ScreenDefinition {
    return this.entry(id).definition as unknown as ScreenDefinition
  }

  entry(id: string): AtomEntry {
    const found = this.atoms.find((a) => a.id === id)
    if (!found) throw new Error(`átomo ${id} no existe en el motor de mentira`)
    return found
  }

  /** Changes an atom's definition (as if the AI edited its file) and announces that the atoms changed. */
  setDefinition(id: string, definition: unknown, fingerprint = String(Math.random())): void {
    const entry = this.entry(id)
    entry.definition = definition as never
    entry.fingerprint = fingerprint
    this.notify({ tables: [], atoms_changed: true })
  }

  /**
   * The engine has another license for the system (one arrived, or the clock crossed a state) and announces it. What is not said
   * stays as a current license; `null` goes back to a free app. What the license denies is set with `deny`.
   */
  setLicense(partial: Partial<LicenseStatus> | null): void {
    this.license = partial && {
      state: 'active',
      system: 'test_system',
      system_version: '1.0.0',
      business_name: 'Test business',
      plan: 'full',
      reason: 'paid',
      pay_url: 'https://pay.example.com/b/1',
      paid_until: '2040-01-31T12:00:00Z',
      refresh_by: '2040-02-05T12:00:00Z',
      grace_days: 7,
      ends_at: '2040-01-31T12:00:00Z',
      blocks_at: '2040-02-07T12:00:00Z',
      cause: 'unpaid',
      seats: 2,
      taken: 2,
      own_seat: 'with',
      problems: [],
      ...partial,
    }
    this.notify({ tables: [], atoms_changed: true })
  }

  // — change stream —
  notify(partial: { tables: string[]; atoms_changed?: boolean }): void {
    const event: ChangeEvent = { seq: ++this.seq, tables: partial.tables, atoms_changed: partial.atoms_changed ?? false }
    this.push(`event: change\nid: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`)
  }

  resync(): void {
    this.push(`event: resync\nid: ${++this.seq}\ndata: ${JSON.stringify({ seq: this.seq, resync: true })}\n\n`)
  }

  heartbeat(): void {
    this.push(`event: heartbeat\ndata: ${JSON.stringify({ seq: this.seq, heartbeat: true })}\n\n`)
  }

  /**
   * The engine renews the window's session: the old one stops being valid (everything that goes out with it is 401) and the streams
   * opened with it are cut. It returns the new session, which the window hands over with `announceSession`.
   */
  renewSession(token = `fake-session-${++this.renewals}`): WindowSession {
    this.token = token
    this.dropStreams()
    return { door: this.door, token, app: this.appId }
  }

  /** As the window does: assigns `window.__VILLAPPS_SESSION__` and then fires `villapps:session` with the same session. */
  announceSession(session: WindowSession, scope: Window = window): void {
    scope.__VILLAPPS_SESSION__ = session
    scope.dispatchEvent(new CustomEvent('villapps:session', { detail: session }))
  }

  // — notices —
  /** A new notice for the caller: it stays in their list and goes out through the open notice streams. */
  addNotice(partial: Partial<Notice> = {}): Notice {
    const notice: Notice = {
      id: (this.noticeList.at(-1)?.id ?? 0) + 1,
      screen: 'app.notes',
      record: 1,
      kind: 'auto',
      event: 'create',
      counts: { create: 1, edit: 0, delete: 0, reload: 0 },
      label: 'Note 1',
      text: null,
      from: null,
      title: 'Notes',
      body: 'New: Note 1',
      at: new Date(0).toISOString(),
      ...partial,
    }
    this.noticeList.push(notice)
    const bytes = this.encoder.encode(`event: notice\nid: ${notice.id}\ndata: ${JSON.stringify(notice)}\n\n`)
    for (const controller of this.noticeControllers) controller.enqueue(bytes)
    return notice
  }

  private noticeRoute(request: RecordedRequest, rest: string, signal?: AbortSignal): Response | null {
    const { method } = request
    if (method === 'GET' && rest === 'notices') {
      const limit = Number(request.query.get('limit') ?? 50)
      return this.json(200, { notices: [...this.noticeList].reverse().slice(0, limit) })
    }
    if (method === 'POST' && rest === 'notices') {
      const body = (request.body ?? {}) as NoticeRequest
      const bad = (rule: string, message: string) => this.error(400, 'bad_request', message, [{ rule, message }])
      if ((body.text ?? '').length > 140) return bad('notice_text_too_long', 'The notice text is up to 140 characters.')
      if (!Array.isArray(body.to) || body.to.length < 1 || body.to.length > 50 || body.to.includes('ai')) return bad('notice_recipients_invalid', 'Who to notify: from 1 to 50.')
      this.sentNotices.push(body)
      const known = new Set(this.noticeRecipients.map((r) => r.to))
      return this.json(200, { results: body.to.map((to) => ({ to, result: known.has(to) ? 'sent' : 'unknown' })) })
    }
    if (method === 'GET' && rest === 'notices/recipients') return this.json(200, { recipients: this.noticeRecipients })
    if (method === 'GET' && rest === 'notices/stream') {
      const after = request.query.get('after')
      this.noticeStreams.push({ after })
      const backlog = this.noticeList.filter((n) => after !== null && n.id > Number(after))
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          this.noticeControllers.add(controller)
          controller.enqueue(this.encoder.encode(': connected\n\n'))
          for (const n of backlog) controller.enqueue(this.encoder.encode(`event: notice\nid: ${n.id}\ndata: ${JSON.stringify(n)}\n\n`))
          signal?.addEventListener('abort', () => {
            this.noticeControllers.delete(controller)
            try {
              controller.error(new DOMException('aborted', 'AbortError'))
            } catch {
              // already closed
            }
          })
        },
      })
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    }
    return null
  }

  /** Cuts all the open streams, like an engine that restarts. */
  dropStreams(): void {
    this.ai.drop()
    for (const controller of this.noticeControllers) {
      try {
        controller.close()
      } catch {
        // already closed
      }
    }
    this.noticeControllers.clear()
    for (const controller of this.controllers) {
      try {
        controller.close()
      } catch {
        // already closed
      }
    }
    this.controllers.clear()
  }

  private push(chunk: string): void {
    const bytes = this.encoder.encode(chunk)
    for (const controller of this.controllers) controller.enqueue(bytes)
  }

  // — routes —
  private json(status: number, body: unknown, extra?: Record<string, string>): Response {
    const r = new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } })
    this.bodies.set(r, body)
    return r
  }

  /** The body of each response it built (to compose a batch without reading it again). */
  private bodies = new WeakMap<Response, unknown>()

  private error(status: number, code: ErrorCode, message: string, details: Json[] = []): Response {
    return this.json(status, { error: { code, message, details } })
  }

  private async route(request: RecordedRequest, signal?: AbortSignal): Promise<Response> {
    const { method, path } = request
    if (method === 'GET' && path === '/v1') return this.json(200, { ...INFO, capabilities: this.capabilities, limits: { ...INFO.limits, min_refetch_ms: this.minRefetchMs, query_max_rows: this.queryMaxRows } })
    if (method === 'GET' && path === '/v1/apps') {
      return this.json(200, { apps: [{ id: this.appId, title: 'My app', folder: '/fake', status: 'approved', api_version: '1.0', language: 'en', dev_origin: 'http://127.0.0.1:5173', pending_dev_origin: null }] })
    }
    if (path.startsWith('/v1/devices/')) {
      const out = this.devices.route(request, this.appId, signal)
      if (out) return out
    }
    const m = new RegExp(`^/v1/apps/${this.appId}/(.*)$`).exec(path)
    if (!m) return this.error(404, 'not_found', `No such route ${path}`)
    const rest = m[1]!
    if (method === 'GET' && rest === 'atoms') return this.json(200, { atoms: this.atoms })
    if (method === 'GET' && rest === 'status') return this.json(200, { app: this.appId, ...this.statusLimits, diagnostics: this.diagnostics, pending_changes: this.pendingChanges, ...(this.license ? { license: this.license } : {}) })
    if (method === 'GET' && rest === 'license') return this.json(200, { license: this.license })
    if (method === 'GET' && rest === 'changes') return this.stream(request, signal)
    // Granting, confirming and seeing what is denied belong to the engine, in its screens: the page's door does not serve them.
    if (/^(grants|full\/|pending\/)/.test(rest)) return this.error(403, 'audience_denied', 'This route is only for the engine screens.', [{ rule: 'audience_denied', message: 'Only the engine screens may do this.' }])
    if (method === 'PUT' && rest === 'window/menu' && this.capabilities.includes(WINDOW_MENU_CAPABILITY)) {
      if (this.windowMenuFails) return this.error(500, 'internal_error', 'The menu could not be saved.')
      this.windowMenus.push((request.body as { collapsed: boolean }).collapsed)
      return this.json(200, request.body)
    }
    const panel = /^panels\/([^/]+)\/open$/.exec(rest)
    if (method === 'POST' && panel) return this.openPanel(panel[1]!, (request.body ?? {}) as Record<string, unknown>)
    const person = this.ai.route(request, rest, signal)
    if (person) return person instanceof Response ? person : this.json(person.status, person.body)
    const asked = this.live.route(request, rest)
    if (asked) return this.json(asked.status, asked.body)
    if (method === 'GET' && rest === 'me') return this.json(200, this.me)
    if (method === 'GET' && rest === 'home' && this.capabilities.includes(PIECES_CAPABILITY)) return this.home(request.query)
    if (this.capabilities.includes(PIECES_CAPABILITY)) {
      if (method === 'GET' && rest === 'brand') return this.brandFailure ? this.error(this.brandFailure.status, this.brandFailure.code, this.brandFailure.message) : this.json(200, this.brand)
      if (method === 'GET' && rest === 'brand/logo') return this.logo()
      const layout = /^screens\/([^/]+)\/layout$/.exec(rest)
      if (layout) return this.layout(request, layout[1]!)
    }
    if (this.capabilities.includes(MAP_CAPABILITY)) {
      const out = this.map.route(request, rest)
      if (out) return out
    }
    if (method === 'GET' && rest === 'audit') return this.auditPage(request.query)
    if (method === 'POST' && rest === 'read') return this.read_(request)
    if (method === 'POST' && rest === 'batch') return this.batch((request.body ?? {}) as { operations?: Array<Record<string, unknown>>; dry_run?: boolean })
    if (rest === 'notices' || rest.startsWith('notices/')) {
      const out = this.noticeRoute(request, rest, signal)
      if (out) return out
    }
    if (/^(uploads|files)(\/|$)/.test(rest)) {
      const out = this.files.route(request, rest)
      if (out) return out
    }
    if (method === 'GET' && rest === 'functions/available') return this.availableFunctions()
    const fn = /^functions\/([^/]+)\/runs(?:\/(\d+)(\/cancel)?)?$/.exec(rest)
    if (fn) {
      const id = decodeURIComponent(fn[1]!)
      if (method === 'POST' && !fn[2]) return this.startFunction(id, (request.body ?? {}) as { input?: unknown; selection?: FakeFunctionSelection })
      if (method === 'GET' && !fn[2]) return this.listFunctionRuns(id)
      if (method === 'GET' && fn[2]) return this.readFunctionRun(id, Number(fn[2]))
      if (method === 'POST' && fn[2] && fn[3]) return this.cancelFunctionRun(id, Number(fn[2]))
    }
    const exp = /^(screens|queries)\/([^/]+)\/export$/.exec(rest)
    if (exp) return this.exportRoute(request, exp[1] as 'screens' | 'queries', decodeURIComponent(exp[2]!))
    if (rest === 'loads' || rest.startsWith('loads/')) return this.loadRoute(request, rest)
    if (method === 'GET' && rest === 'sources') return this.json(200, { sources: [] })
    // Seeing all the entries and writing a notice's secret belong to the owner, in the engine's screens.
    if (rest === 'entries' || /^entries\/[^/]+\/secret$/.test(rest)) return this.error(403, 'audience_denied', 'This route is only for the engine screens.', [{ rule: 'audience_denied', message: 'Only the engine screens may do this.' }])
    if (method === 'GET' && rest === 'entries/available') return this.availableEntries()
    const links = /^entries\/([^/]+)\/links$/.exec(rest)
    if (links && method === 'GET') return this.listEntryLinks(decodeURIComponent(links[1]!), request.query.get('record'))
    if (links && method === 'POST') return this.createEntryLink(decodeURIComponent(links[1]!), (request.body ?? {}) as EntryLinkOptions)
    const link = /^entry-links\/([^/]+)$/.exec(rest)
    if (link && method === 'DELETE') return this.revokeEntryLink(decodeURIComponent(link[1]!))
    const step = /^ai-steps\/([^/]+)\/runs$/.exec(rest)
    if (method === 'POST' && step) return this.runAiStep(decodeURIComponent(step[1]!), (request.body ?? {}) as { input?: Record<string, unknown>; context?: { process?: string; record?: string } })
    const q = /^queries\/([^/]+)\/run$/.exec(rest)
    if (method === 'POST' && q) {
      this.runs.push({ id: decodeURIComponent(q[1]!), params: (request.body as { params?: QueryParams } | undefined)?.params })
      try {
        return this.json(200, this.execute(decodeURIComponent(q[1]!), (request.body as { params?: QueryParams } | undefined)?.params))
      } catch (error) {
        return this.queryFailure(error)
      }
    }
    const r = /^screens\/([^/]+)\/(?:records(?:\/(\d+))?|prints)$/.exec(rest)
    if (!r) return this.error(404, 'not_found', `No such route ${path}`)
    const entry = this.atoms.find((a) => a.id === r[1] && a.kind === 'screen')
    if (!entry) return this.error(404, 'not_found', `Unknown screen ${r[1]}`)
    if (!entry.granted) return this.error(403, 'permission_denied', `You are not allowed to use ${entry.id}.`, [{ atom: entry.ref, rule: 'denied', message: 'The person denied this screen to the AI.' }])
    const screen = entry.definition as unknown as ScreenDefinition
    const table = screen.table!
    if (rest.endsWith('/prints')) return method === 'POST' ? this.printed(entry, screen, table, (request.body as { records: number[] }).records) : this.error(400, 'bad_request', `Unsupported ${method} ${path}`)
    const id = r[2] ? Number(r[2]) : null
    if (id === null) {
      if (method === 'GET') return this.list(entry, screen, table, request.query)
      if (method === 'POST') return this.saveProposed(request, () => this.createOnce(request, () => this.saveLive(request, entry.id, null, () => this.create(entry, screen, table, (request.body as { values: Json }).values))))
    } else {
      const row = (this.tables[table] ?? []).find((x) => x.id === id)
      if (!row) return this.error(404, 'not_found', `No record ${id}.`)
      if (method === 'GET') return this.json(200, this.envelope(entry, screen, row))
      if (method === 'PATCH') return this.saveProposed(request, () => this.saveLive(request, entry.id, id, () => this.update(entry, screen, table, row, request.body as { values: Json; expect_updated_at?: string })))

      if (method === 'DELETE') {
        const out = this.remove(entry, screen, table, row)
        if (out.ok && this.autoNotify) this.notify({ tables: [table] })
        return out
      }
    }
    return this.error(400, 'bad_request', `Unsupported ${method} ${path}`)
  }

  private availableFunctions(): Response {
    const list = this.atoms
      .filter((a) => a.kind === 'function' && a.granted && (this.functionDefs.get(a.id)?.state ?? 'approved') === 'approved')
      .map((a) => {
        const d = this.functionDefs.get(a.id)!
        return {
          id: a.id,
          title: localText(d.title),
          description: d.description === undefined ? null : localText(d.description),
          input: d.input ?? null,
          buttons: (d.buttons ?? []).map((b) => ({ screen: b.screen, label: localText(b.label), selection: b.selection })),
        }
      })
    return this.json(200, { functions: list })
  }

  private functionAtom(id: string): { atom: AtomEntry; def: FakeFunctionDefinition } | Response {
    const atom = this.atoms.find((a) => a.id === id && a.kind === 'function')
    const def = this.functionDefs.get(id)
    if (!atom || !def) return this.error(404, 'not_found', `There is no action with code "${id}".`)
    if (!atom.granted) return this.denial(`function:${id}`, `You are not allowed to run the action "${id}".`)
    return { atom, def }
  }

  private startFunction(id: string, body: { input?: unknown; selection?: FakeFunctionSelection }): Response {
    const found = this.functionAtom(id)
    if (found instanceof Response) return found
    const { def } = found
    const state = def.state ?? 'approved'
    if (state !== 'approved') return this.error(409, 'conflict', `The action "${id}" is not approved (${state}).`, [{ rule: 'function_not_approved', atom: `function:${id}`, message: `The action is ${state}.` }])
    const input = body.input ?? null
    const bad = (field: string, message: string, rule = 'function_input_invalid') => this.error(400, 'bad_request', message, [{ rule, field, message }])
    if (input !== null && def.input === undefined) return bad('/input', 'The action declares no input.')
    if (JSON.stringify(input).length > 65_536) return bad('/input', 'The input is over 65536 bytes.', 'function_run_input_too_large')
    if (def.input !== undefined) {
      const misfit = checkFunctionInput(def.input, input, '')
      if (misfit) return bad(misfit.pointer || '/', misfit.message)
    }
    const selection = body.selection ?? null
    if (selection && !(def.buttons ?? []).some((b) => b.screen === selection.screen)) {
      return this.error(400, 'bad_request', `The action has no button on "${selection.screen}".`, [{ rule: 'unknown_reference', field: '/selection/screen', message: `The action has no button on "${selection.screen}".` }])
    }
    const run: FakeFunctionRun = { id: this.functionRuns.length + 1, function: id, input, selection, state: 'running', reason: null }
    this.functionRuns.push(run)
    const plan = this.functionAnswers.get(id)?.plan ?? {}
    this.functionState.set(run.id, { pending: [...(plan.progress ?? [])], progress: null, result: null, error: null, log: [] })
    return this.json(202, this.functionBody(run))
  }

  /** The run as the contract delivers it (without the log of whoever asks for it). */
  private functionBody(run: FakeFunctionRun): Json {
    const st = this.functionState.get(run.id)!
    const at = '2026-01-01T00:00:00Z'
    return {
      id: run.id, function: run.function, state: run.state, reason: run.reason, started_by: 'owner', timeout_seconds: 60,
      progress: st.progress, error: st.error, queued_at: at, started_at: at, ended_at: ['queued', 'running'].includes(run.state) ? null : at,
      input: run.input, selection: run.selection, result: st.result, log: st.log, log_dropped: 0,
    }
  }

  private async readFunctionRun(id: string, runId: number): Promise<Response> {
    const found = this.functionAtom(id)
    if (found instanceof Response) return found
    const run = this.functionRuns.find((r) => r.id === runId && r.function === id)
    if (!run) return this.error(404, 'not_found', `There is no run ${runId} of "${id}".`)
    const st = this.functionState.get(run.id)!
    if (run.state === 'running') {
      // Every read of a run that continues brings a progress update; when they run out, the run ends.
      if (st.pending.length > 0) st.progress = st.pending.shift()
      else await this.finishFunction(run, st)
    }
    return this.json(200, this.functionBody(run))
  }

  private async finishFunction(run: FakeFunctionRun, st: { result: unknown; error: { name: string; message: string } | null }): Promise<void> {
    const fixed = this.functionAnswers.get(run.function)
    const fail = fixed?.plan.fail
    if (fail && 'interrupted' in fail) {
      run.state = 'interrupted'
      run.reason = fail.interrupted
      return
    }
    if (fail) {
      run.state = 'failed'
      st.error = { name: fail.name ?? 'Error', message: fail.message ?? 'The action failed.' }
      return
    }
    try {
      const a = fixed?.answer
      st.result = typeof a === 'function' ? await (a as FakeFunctionAnswerer)(run.input, run.selection) : (a ?? null)
      run.state = 'done'
    } catch (error) {
      run.state = 'failed'
      st.error = { name: (error as Error).name || 'Error', message: (error as Error).message }
    }
  }

  private cancelFunctionRun(id: string, runId: number): Response {
    const found = this.functionAtom(id)
    if (found instanceof Response) return found
    const run = this.functionRuns.find((r) => r.id === runId && r.function === id)
    if (!run) return this.error(404, 'not_found', `There is no run ${runId} of "${id}".`)
    if (run.state === 'queued' || run.state === 'running') {
      run.state = 'interrupted'
      run.reason = 'cancelled'
    }
    return this.json(200, this.functionBody(run))
  }

  private listFunctionRuns(id: string): Response {
    const found = this.functionAtom(id)
    if (found instanceof Response) return found
    const runs = this.functionRuns.filter((r) => r.function === id).reverse().map((r) => {
      const { input: _i, selection: _s, result: _r, log: _l, log_dropped: _d, ...summary } = this.functionBody(r)
      return summary
    })
    return this.json(200, { runs })
  }

  private entryAtom(id: string): { atom: AtomEntry; def: FakeEntryDefinition } | Response {
    const atom = this.atoms.find((a) => a.id === id && a.kind === 'entry')
    const def = this.entryDefs.get(id)
    if (!atom || !def) return this.error(404, 'not_found', `There is no entry "${id}".`, [{ rule: 'entry_unknown', message: `There is no entry "${id}".` }])
    return { atom, def }
  }

  /** Why the caller cannot do the entry's write themselves (or nothing). */
  private refuseEntry(atom: AtomEntry, def: FakeEntryDefinition): Response | null {
    if (!atom.granted) return this.denial(atom.ref, `You are not allowed to make links of "${atom.id}".`)
    const screen = this.atoms.find((a) => a.kind === 'screen' && a.id === def.screen)
    if (!screen) return this.error(409, 'atom_unavailable', `The entry "${atom.id}" is not available.`, [{ rule: 'unavailable', atom: atom.ref, message: 'Its screen is gone.' }])
    if (!screen.granted) return this.denial(screen.ref, `You are not allowed to use ${screen.id}.`)
    return this.refuseAction(screen, def.writes === 'update' ? 'edit' : 'create') ?? this.refuseFields(screen, entryFields(def))
  }

  private availableEntries(): Response {
    const open = this.entryHost.server_mode && this.entryHost.account
    const list = !open
      ? []
      : this.atoms
          .filter((a) => a.kind === 'entry')
          .map((a) => ({ a, d: this.entryDefs.get(a.id)! }))
          .filter(({ a, d }) => d.mode === 'form' && this.refuseEntry(a, d) === null)
          .map(({ a, d }) => ({
            id: a.id,
            title: localText(d.title),
            description: d.description === undefined ? null : localText(d.description),
            screen: d.screen,
            writes: d.writes ?? 'create',
            fields: entryFields(d),
            expires_hours: lifeHours(d.expires ?? '7d'),
            uses: d.uses ?? 1,
          }))
    return this.json(200, { entries: list })
  }

  private createEntryLink(id: string, options: EntryLinkOptions): Response {
    const found = this.entryAtom(id)
    if (found instanceof Response) return found
    const { atom, def } = found
    if (def.mode === 'hook') return this.error(403, 'permission_denied', 'Only the owner, on an engine screen, makes a link of a hook.', [{ rule: 'owner_only', atom: atom.ref, message: 'Only the owner may do this.' }])
    const refused = this.refuseEntry(atom, def)
    if (refused) return refused
    const invalid = (rule: string, field: string, message: string) => this.error(422, 'validation_failed', message, [{ rule, field, message }])
    const updates = def.writes === 'update'
    if (updates && options.record === undefined) return invalid('entry_record_required', 'record', 'The entry changes a record: say which one.')
    if (!updates && options.record !== undefined) return invalid('entry_record_not_allowed', 'record', 'The entry creates a record: it takes none.')
    if (options.record !== undefined) {
      const screen = this.atoms.find((a) => a.kind === 'screen' && a.id === def.screen)!
      const row = (this.tables[this.screen(screen.id).table!] ?? []).find((r) => r.id === options.record)
      if (!row) return this.error(404, 'not_found', `No record ${options.record}.`)
      const frozen = this.refuseFrozen(screen, this.screen(screen.id), row)
      if (frozen) return frozen
    }
    const declared = lifeHours(def.expires ?? '7d')
    if (options.expires_in !== undefined && !/^[1-9][0-9]{0,3}(h|d)$/.test(options.expires_in)) return invalid('pattern', 'expires_in', 'Hours (24h) or days (7d).')
    const hours = options.expires_in === undefined ? declared : lifeHours(options.expires_in)
    if (hours > declared) return invalid('max', 'expires_in', `A link of this entry lasts at most ${declared} hours.`)
    const uses = options.uses ?? def.uses ?? 1
    if (uses > (def.uses ?? 1)) return invalid('max', 'uses', `A link of this entry has at most ${def.uses ?? 1} uses.`)
    const conflict = (rule: string, message: string) => this.error(409, 'conflict', message, [{ rule, message }])
    if (!this.entryHost.server_mode) return conflict('entries_need_server', 'Entries need an engine in server mode.')
    if (!this.entryHost.account) return conflict('account_required', 'Entries need an account.')
    const failure = this.entryFailure
    if (failure) return this.error(failure.status, failure.code, failure.message, [{ rule: failure.rule, message: failure.message }])
    const n = this.entryLinks.length + 1
    const linkId = [...n.toString(2).padStart(26, '0')].map((b) => (b === '0' ? 'a' : 'b')).join('')
    const now = Date.now()
    const me = this.me.person
    const link: EntryLink = {
      id: linkId, entry: id, mode: 'form', record: options.record ?? null,
      created_by: this.entryCaller(), created_by_name: me?.name ?? null,
      created_at: new Date(now).toISOString(), expires_at: new Date(now + hours * 3_600_000).toISOString(),
      uses_max: uses, limit_per_hour: def.limit_per_hour ?? 20, written: 0, last_written_at: null,
      state: 'live', revoked_at: null, revoked_reason: null, rejected: 0, last_rejection: null, last_rejection_at: null,
      url: `https://entries.example/e/${linkId}#fake-public-key-${n}`,
    }
    this.entryLinks.push(link)
    return this.json(201, this.entryLinkBody(link))
  }

  /** Whoever uses the page, as it is left in `created_by`. */
  private entryCaller(): EntryLink['created_by'] {
    return this.me.group !== 'owner' && this.me.person ? `person:${this.me.person.account}` : 'owner'
  }

  /** In the app's page everyone, the owner too, sees and revokes only the links they created from it. */
  private ownsEntryLink(link: EntryLink): boolean {
    return link.created_by === this.entryCaller()
  }

  private entryLinkState(link: EntryLink): EntryLinkState {
    if (link.revoked_at !== null) return 'revoked'
    if (Date.parse(link.expires_at) <= Date.now()) return 'expired'
    if (link.uses_max !== null && (this.entryReceived.get(link.id) ?? 0) >= link.uses_max) return 'used'
    return link.state
  }

  /** The link as the engine answers it: with its current state, and its address only while it is usable. */
  private entryLinkBody(link: EntryLink): EntryLink {
    const state = this.entryLinkState(link)
    return { ...link, state, url: state === 'live' || state === 'pending' ? link.url : null }
  }

  private listEntryLinks(id: string, record: string | null): Response {
    const found = this.entryAtom(id)
    if (found instanceof Response) return found
    const list = this.entryLinks
      .filter((l) => l.entry === id && this.ownsEntryLink(l) && (record === null || l.record === Number(record)))
      .reverse()
      .map((l) => this.entryLinkBody(l))
    return this.json(200, { links: list })
  }

  private revokeEntryLink(id: string): Response {
    const link = this.entryLinks.find((l) => l.id === id)
    if (!link || !this.ownsEntryLink(link)) return this.error(404, 'not_found', `There is no link ${id}.`, [{ rule: 'entry_link_unknown', message: `There is no link ${id}.` }])
    // An expired one is also revoked: what arrived in time and has not been collected no longer gets in.
    if (!['revoked', 'used'].includes(this.entryLinkState(link))) link.revoked_at = new Date().toISOString()
    return this.json(200, this.entryLinkBody(link))
  }

  private runAiStep(step: string, body: { input?: Record<string, unknown>; context?: { process?: string; record?: string } }): Response {
    const input = body.input ?? {}
    const atom = this.atoms.find((a) => a.id === step && a.kind === 'ai-step')
    if (!atom) return this.error(404, 'not_found', `There is no AI step "${step}".`)
    const definition = atom.definition as unknown as FakeAiStepDefinition
    // A malformed input (or an overlong context) is not a run, as in the engine.
    const bad = checkAiStepInput(definition, input)
    if (bad) {
      const message = `The step's input "${bad.name}" is not valid: ${bad.message}.`
      return this.error(400, 'bad_request', message, [{ rule: bad.rule, field: bad.name, message }])
    }
    for (const [name, max] of [['process', 80], ['record', 200]] as const) {
      const v = body.context?.[name]
      if (typeof v === 'string' && [...v].length > max) {
        const message = `"context.${name}" is at most ${max} characters.`
        return this.error(400, 'bad_request', message, [{ rule: 'max_length', field: `/context/${name}`, message }])
      }
    }
    let answer: FakeAiAnswer
    let attempts = 0
    let misfit: Misfit | null = null
    let output: Record<string, unknown> | null = null
    if (!atom.granted) answer = { rule: 'denied', message: `You are not allowed to run the AI step "${step}".` }
    else {
      const fixed = this.aiAnswers.get(step)
      if (!fixed) answer = { rule: 'ai_client_not_chosen' }
      else {
        // Like the engine's runner: each attempt uses up an answer; one that does not fit is asked again.
        const tries = Math.min(Math.max(definition.attempts ?? 3, 1), 5)
        answer = { rule: 'ai_step_answer_invalid' }
        for (let i = 0; i < tries; i++) {
          const n = fixed.used++
          const list = fixed.answers
          const next = typeof list === 'function' ? list(input, n) : list[Math.min(n, list.length - 1)]!
          attempts = i + 1
          if (!('output' in next)) {
            answer = next
            break
          }
          const checked = checkAiStepAnswer(definition.output, next.output)
          if ('misfit' in checked) {
            misfit = checked.misfit
            continue
          }
          output = checked.output
          answer = { output }
          misfit = null
          break
        }
      }
    }
    const status = 'output' in answer ? 'answered' : answer.rule === 'denied' ? 'denied' : 'failed'
    const rule = 'output' in answer ? null : answer.rule
    // Those that do not reach the AI have no attempts (like the engine).
    if (rule && UNREACHED.has(rule)) attempts = 0
    const records = Object.fromEntries((definition.input ?? []).filter((i) => i.type === 'record').map((i) => [i.name, i.screen ?? null]))
    const sent = Object.fromEntries(
      Object.entries(withDefaults(definition, input)).map(([k, v]) => [k, k in records && v !== null ? { id: v } : v]),
    )
    const runId = this.aiStepRuns.length + 1
    this.aiStepRuns.push({ step, input, context: body.context, status, rule })
    const answered = status === 'answered'
    this.addAudit({
      actor: { group: 'owner', via: 'app_page' },
      action: 'ai_step',
      screen: null,
      record: null,
      after: {
        '@step': step, '@run': runId, '@status': status, '@rule': rule,
        '@client': status === 'denied' || rule === 'ai_client_not_chosen' ? null : 'test-fake',
        '@client_version': status === 'denied' || rule === 'ai_client_not_chosen' ? null : '0.0.0-fake',
        '@process': body.context?.process ?? null, '@record': body.context?.record ?? null,
        '@input': JSON.stringify(sent), '@input_records': JSON.stringify(records),
        '@output': answered ? JSON.stringify(output) : null,
        '@attempts': attempts, '@duration_ms': 0,
      },
    } as never)
    if (answered) {
      return this.json(200, { run: runId, step, status: 'answered', output, client: { id: 'test-fake', version: '0.0.0-fake' }, attempts, duration_ms: 0 })
    }
    const failedRule = rule!
    const message = ('message' in answer && answer.message) || aiStepMessage(failedRule, step)
    const [httpStatus, code]: [number, ErrorCode] =
      failedRule === 'denied' ? [403, 'permission_denied'] : failedRule === 'ai_step_answer_invalid' ? [422, 'validation_failed'] : failedRule === 'ai_step_timeout' ? [504, 'query_timeout'] : [409, 'conflict']
    const detail: Json = { rule: failedRule, message, ...(failedRule === 'denied' ? { atom: `ai-step:${step}` } : {}) }
    if (failedRule === 'ai_step_answer_invalid' && misfit) {
      const at = misfit.pointer || '/'
      Object.assign(detail, { field: misfit.pointer, message: `Last answer did not fit at "${at}": ${misfit.message}.` })
    }
    return this.error(httpStatus, code, message, [detail])
  }

  /** `POST …/batch`: the writes in order, all or none; the one that fails carries its `index` (like the engine). */
  private batch(body: { operations?: Array<Record<string, unknown>>; dry_run?: boolean }): Response {
    const ops = body.operations ?? []
    if (ops.length < 1 || ops.length > 100) return this.error(400, 'bad_request', 'From 1 to 100 operations.', [{ rule: 'max_items', field: 'operations', message: 'From 1 to 100 operations.' }])
    const saved = { tables: structuredClone(this.tables), audit: this.auditLog.length, nextId: { ...this.nextId }, notify: this.autoNotify }
    const restore = () => {
      this.tables = saved.tables
      this.auditLog.length = saved.audit
      this.nextId = saved.nextId
      this.autoNotify = saved.notify
    }
    this.autoNotify = false
    const results: Json[] = []
    const touched = new Set<string>()
    for (const [index, op] of ops.entries()) {
      const screenId = String(op.screen ?? '')
      const entry = this.atoms.find((a) => a.id === screenId && a.kind === 'screen')
      let r: Response
      if (!entry) r = this.error(404, 'not_found', `Unknown screen ${screenId}`)
      else if (!entry.granted) r = this.error(403, 'permission_denied', `You are not allowed to use ${entry.id}.`, [{ atom: entry.ref, rule: 'denied', message: 'The person denied this screen to the AI.' }])
      else {
        const screen = entry.definition as unknown as ScreenDefinition
        const table = screen.table!
        touched.add(table)
        const row = op.op === 'create' ? undefined : (this.tables[table] ?? []).find((x) => x.id === Number(op.id))
        if (op.op !== 'create' && !row) r = this.error(404, 'not_found', `No record ${String(op.id)}.`)
        else if (op.op === 'create') r = this.create(entry, screen, table, (op.values ?? {}) as Json)
        else if (op.op === 'update') r = this.update(entry, screen, table, row!, { values: (op.values ?? {}) as Json, expect_updated_at: op.expect_updated_at as string | undefined })
        else if (op.op === 'delete') {
          r = this.remove(entry, screen, table, row!)
        } else r = this.error(400, 'bad_request', `Unknown op ${String(op.op)}.`)
      }
      if (!r.ok) {
        restore()
        return this.withIndex(r, index)
      }
      const out = this.bodies.get(r) as { record?: { id: number; updated_at?: string }; deleted?: { id: number } } | undefined
      const id = out?.record?.id ?? out?.deleted?.id ?? Number(op.id)
      results.push({ op: String(op.op), screen: screenId, id, ...(out?.record?.updated_at ? { updated_at: out.record.updated_at } : {}) })
    }
    if (body.dry_run) {
      restore()
      return this.json(200, { dry_run: true, results })
    }
    this.autoNotify = saved.notify
    if (this.autoNotify) this.notify({ tables: [...touched] })
    return this.json(200, { results })
  }

  /** The error response of a batch operation, with its `index` in each detail. */
  private withIndex(r: Response, index: number): Response {
    const error = (this.bodies.get(r) as { error?: { code: ErrorCode; message: string; details?: Json[] } } | undefined)?.error
    if (!error) return r
    const details = (error.details?.length ? error.details : [{ message: error.message }]).map((d) => ({ ...d, index }))
    return this.error(r.status, error.code, error.message, details)
  }

  // — permissions and changes to confirm —
  /**
   * The person denies the AI something (and the page with it) in the engine's permissions screen: a field
   * (`field:app.notes.cost`), an action (`action:app.notes.delete`) or a whole atom (`screen:…`, `query:…`, `tool:…`).
   * Announces that the atoms changed, like the engine. `rule` is the rejection's rule (`denied` if not given; with a
   * license, `license_read_only`, `license_no_seat`…).
   */
  deny(ref: AtomRef | string, options: { notify?: boolean; rule?: string } = {}): void {
    if (options.rule) this.denialRules.set(ref, options.rule)
    else this.denialRules.delete(ref)
    this.setDenied(ref, true, options.notify ?? true)
  }

  allow(ref: AtomRef | string, options: { notify?: boolean } = {}): void {
    this.setDenied(ref, false, options.notify ?? true)
  }

  /** With `notify: false` the engine does not announce: the page carries on with what it read (to test the `403` of an out-of-date page). */
  private setDenied(ref: string, denied: boolean, notify: boolean): void {
    const [kind, id = ''] = ref.split(':') as [string, string]
    if (kind === 'field' || kind === 'action') {
      const screenId = id.split('.').slice(0, 2).join('.')
      const entry = this.entry(screenId)
      const rest = (entry.denied ?? []).filter((r) => r !== ref)
      entry.denied = (denied ? [...rest, ref] : rest) as AtomEntry['denied']
      if (kind === 'action' && id.endsWith('.view')) entry.granted = !denied
    } else {
      // Two atoms of different kinds can have the same name (a screen and its entry): the kind of the reference decides.
      const entry = this.atoms.find((a) => a.id === id && a.kind === kind) ?? this.entry(id)
      entry.granted = !denied
      const rule = this.denialRules.get(ref)
      if (denied && rule?.startsWith('license_')) entry.license_rule = rule
      else delete entry.license_rule
    }
    if (notify) this.notify({ tables: [], atoms_changed: true })
  }

  private deniedFields(entry: AtomEntry): string[] {
    const prefix = `field:${entry.id}.`
    return (entry.denied ?? []).filter((r) => r.startsWith(prefix)).map((r) => r.slice(prefix.length))
  }

  private denial(atom: string, message: string, rule = 'denied', field?: string): Response {
    return this.error(403, 'permission_denied', message, [{ atom, rule: this.denialRules.get(atom) ?? rule, message: atom.startsWith('field:') ? 'The person denied this field to the AI.' : 'The person denied this action to the AI.', ...(field ? { field } : {}) }])
  }

  private refuseAction(entry: AtomEntry, action: 'create' | 'edit' | 'delete'): Response | null {
    const ref = `action:${entry.id}.${action}`
    if (!(entry.denied ?? []).includes(ref as never)) return null
    const title = (entry.definition as { title?: string | Record<string, string> } | null)?.title
    const name = typeof title === 'string' ? title : (title?.en ?? entry.id)
    return this.denial(ref, `You are not allowed to ${action === 'edit' ? 'edit' : action} in ${name}.`)
  }

  private refuseFields(entry: AtomEntry, names: string[]): Response | null {
    const denied = this.deniedFields(entry)
    const hit = names.find((n) => denied.includes(n))
    return hit ? this.denial(`field:${entry.id}.${hit}`, `You are not allowed to use the field ${hit}.`, 'denied', hit) : null
  }

  /**
   * A change that loses data is left to confirm, as in the engine: the atom keeps being served, the state
   * says so (`removal_waits`) and the copy is already taken. Without `field`, it is a whole screen.
   */
  addPendingChange(options: { screen: string; field?: string; valuesLost: number; rowsAffected?: number; countsWithheld?: boolean; freezes?: boolean }): PendingChange {
    const entry = this.entry(options.screen)
    const id = (this.pendingChanges.at(-1)?.id ?? 0) + 1
    const atom = (options.field ? `field:${options.screen}.${options.field}` : `screen:${options.screen}`) as AtomRef
    const change: PendingChange = {
      id,
      atom,
      file: entry.file,
      change: options.freezes ? 'freeze_existing' : options.field ? 'remove_field' : 'remove_screen',
      summary: `This change deletes ${options.valuesLost} values; a copy is kept.`,
      // With the count reserved the engine sends zeros and the mark: the numbers mean nothing.
      rows_affected: options.countsWithheld ? 0 : (options.rowsAffected ?? options.valuesLost),
      values_lost: options.countsWithheld ? 0 : options.valuesLost,
      ...(options.countsWithheld ? { counts_withheld: true } : {}),
      fingerprint: `fp${id}`,
      copy: { name: `${options.screen.split('.')[1]}__${options.field ?? 'screen'}__${id}`, taken_at: '2026-11-22T18:04:05.120Z' },
      status: 'pending',
      created_at: '2026-11-22T18:04:05.120Z',
    }
    this.pendingChanges = [...this.pendingChanges, change]
    this.diagnostics = [...this.diagnostics, { severity: 'warning', file: entry.file, atom, rule: 'removal_waits', message: `The file removes ${options.field ?? options.screen}, which holds data; it waits for the person.`, using_last_valid: true }]
    entry.state = 'pending_change'
    this.notify({ tables: [], atoms_changed: true })
    return change
  }

  private resolvePending(id: number, how: 'confirm' | 'reject' | 'comes_back'): void {
    const change = this.pendingChanges.find((c) => c.id === id)
    if (!change) throw new Error(`no hay cambio por confirmar ${id}`)
    const [kind, ref = ''] = change.atom.split(':') as [string, string]
    const screenId = ref.split('.').slice(0, 2).join('.')
    const entry = this.entry(screenId)
    this.pendingChanges = this.pendingChanges.filter((c) => c.id !== id)
    this.diagnostics = this.diagnostics.filter((d) => !(d.atom === change.atom && d.rule === 'removal_waits'))
    if (how === 'confirm') {
      if (kind === 'field') {
        const definition = entry.definition as unknown as ScreenDefinition
        const name = ref.split('.')[2]!
        entry.definition = { ...definition, fields: (definition.fields ?? []).filter((f) => f.name !== name), list: definition.list ? { ...definition.list, columns: definition.list.columns.filter((c) => c !== name) } : definition.list } as never
      } else {
        this.atoms = this.atoms.filter((a) => a.id !== screenId)
      }
    } else if (how === 'reject') {
      this.diagnostics = [...this.diagnostics, { severity: 'warning', file: change.file, atom: change.atom, rule: 'change_rejected', message: 'The person rejected this change; the file still asks for it.', using_last_valid: true }]
    }
    if (this.atoms.includes(entry)) entry.state = 'valid'
    this.notify({ tables: [], atoms_changed: true })
  }

  /** The person confirms in the engine's screen: what was removed is applied and the change disappears. */
  confirmPending(id: number): void {
    this.resolvePending(id, 'confirm')
  }

  /** The person rejects: the field stays and the state says `change_rejected` as long as the file asks for the same. */
  rejectPending(id: number): void {
    this.resolvePending(id, 'reject')
  }

  /** The file brings the field back: the change disappears by itself. */
  fileBringsBack(id: number): void {
    this.resolvePending(id, 'comes_back')
  }

  private openPanel(panel: string, args: Record<string, unknown>): Response {
    const bad = (message: string) => this.error(400, 'bad_request', message, [{ rule: 'panel_arguments', message }])
    const takes: Record<PanelName, string[]> = { grants: ['focus'], 'pending-changes': ['focus'], record: ['screen', 'record'], account: [], people: ['focus'], sharing: [], loads: [], sources: [], production: [], undo: ['focus'], brand: [], map: [], blueprint: [], messages: [] }
    if (!(panel in takes)) return this.error(404, 'not_found', `No such panel ${panel}.`)
    // An engine without the `messages-panel` capability does not know the panel: it answers 404 like an older one.
    if (panel === 'messages' && !this.capabilities.includes('messages-panel')) return this.error(404, 'not_found', `No such panel ${panel}.`)
    const allowed = takes[panel as PanelName]
    for (const key of Object.keys(args)) if (!allowed.includes(key)) return bad(`The panel ${panel} does not take ${key}.`)
    if (panel === 'grants' && args.focus !== undefined && typeof args.focus !== 'string') return bad('focus is an atom reference.')
    if (panel === 'pending-changes' && args.focus !== undefined && !Number.isInteger(args.focus)) return bad('focus is a pending change id.')
    if (panel === 'record') {
      if (typeof args.screen !== 'string') return bad('The record panel needs a screen.')
      if (args.record !== undefined && !Number.isInteger(args.record)) return bad('record is a record id.')
    }
    if (panel === 'undo' && args.focus !== undefined && typeof args.focus !== 'string') return bad('focus is a call id.')
    this.panels.push({ panel: panel as PanelName, args })
    if (this.panelFailure) return this.error(this.panelFailure.status, this.panelFailure.code, this.panelFailure.message)
    return this.json(202, { opened: !this.panelNotOpened })
  }

  // — log —
  /**
   * Records a write in the log, as the AI or the person (by default, an AI through the control channel) and, if
   * `autoNotify`, announces the change of that screen's tables. Returns the entry with its `id` and its time.
   */
  addAudit(partial: Partial<Omit<AuditEntry, 'id'>> & { screen?: string | null }): AuditEntry {
    const entry: AuditEntry = {
      id: this.auditLog.length === 0 ? 1 : this.auditLog[this.auditLog.length - 1]!.id + 1,
      at: new Date(Date.UTC(2026, 10, 22, 17, 0, this.auditLog.length)).toISOString(),
      actor: { group: 'ai', name: 'claude-code', via: 'control_channel' },
      screen: 'app.notes',
      action: 'create',
      record: 1,
      before: null,
      after: null,
      ...partial,
    } as AuditEntry
    this.auditLog.push(entry)
    const screen = entry.screen ? this.atoms.find((a) => a.id === entry.screen && a.kind === 'screen') : undefined
    const table = (screen?.definition as { table?: string } | undefined)?.table
    if (this.autoNotify) this.notify({ tables: table ? [table] : [] })
    return entry
  }

  private personWrote(screen: string, action: 'create' | 'update' | 'delete' | 'retire' | 'print', record: number): void {
    const entry: AuditEntry = {
      id: this.auditLog.length === 0 ? 1 : this.auditLog[this.auditLog.length - 1]!.id + 1,
      at: new Date().toISOString(),
      actor: { group: 'owner', via: 'app_page' },
      screen,
      action,
      record,
      before: null,
      after: null,
    }
    this.auditLog.push(entry)
  }

  private auditPage(query: URLSearchParams): Response {
    this.audits.push(Object.fromEntries(query.entries()))
    if (this.auditFailure) return this.error(this.auditFailure.status, this.auditFailure.code, this.auditFailure.message)
    const limit = Number(query.get('limit') ?? 50)
    const before = query.get('cursor') ? Number(atob(query.get('cursor')!)) : Infinity
    const screen = query.get('screen')
    const record = query.get('record')
    const group = query.get('group')
    const person = query.get('person')
    const client = query.get('client')
    const action = query.get('action')
    const since = query.get('since')
    const visible = this.auditLog
      .filter((e) => e.id < before)
      .filter((e) => !screen || e.screen === screen)
      .filter((e) => !record || e.record === Number(record))
      .filter((e) => !group || e.actor.group === group)
      .filter((e) => !person || e.actor.person?.account === person)
      .filter((e) => !client || e.actor.client?.name === client)
      .filter((e) => !action || e.action === action)
      .filter((e) => !since || e.at >= since)
      // Like the engine: the page acts with the AI's rights and these do not reach it through any door.
      .filter((e) => !FULL_RIGHTS_ACTIONS.has(e.action))
      // Like the engine: only what belongs to screens the AI can see.
      .filter((e) => !e.screen || this.atoms.find((a) => a.id === e.screen && a.kind === 'screen')?.granted !== false)
      .sort((a, b) => b.id - a.id)
    const page = visible.slice(0, limit)
    const next = visible.length > limit ? btoa(String(page[page.length - 1]!.id)) : null
    return this.json(200, { entries: page, next_cursor: next })
  }

  // — queries —
  private execute(id: string, params: QueryParams = {}): { columns: ResultColumn[]; rows: unknown[][]; truncated: boolean } {
    const query = this.queries.get(id)
    const entry = this.atoms.find((a) => a.id === id && a.kind === 'query')
    if (!query || !entry) throw new FakeQueryError(404, 'not_found', 'not_found', `No query ${id}.`)
    if (entry.state === 'unavailable') throw new FakeQueryError(409, 'atom_unavailable', 'unavailable', `The query ${id} is unavailable.`)
    if (!entry.granted) throw new FakeQueryError(403, 'permission_denied', 'denied', `You are not allowed to use ${id}.`)
    const hit = (query.reads ?? []).find((ref) => this.entry(ref.slice(6).split('.').slice(0, 2).join('.')).denied?.includes(ref as never))
    if (hit) throw new FakeQueryError(403, 'permission_denied', 'denied_columns', `Denied fields in ${hit.split('.')[1]}: ${hit.split('.')[2]}.`, hit)
    const resolved: Record<string, string | number | boolean | null> = {}
    for (const spec of query.params ?? []) {
      const given = params[spec.name]
      if (given === undefined || given === null) {
        if (spec.required && given === undefined) throw new FakeQueryError(422, 'query_failed', 'param_missing', `The parameter ${spec.name} is required.`)
        resolved[spec.name] = spec.default ?? null
      } else {
        if (spec.type === 'integer' && !Number.isInteger(given)) throw new FakeQueryError(422, 'query_failed', 'param_type', `The parameter ${spec.name} must be an integer.`)
        resolved[spec.name] = given
      }
    }
    for (const name of Object.keys(params)) if (!(query.params ?? []).some((p) => p.name === name)) throw new FakeQueryError(422, 'query_failed', 'param_type', `Unknown parameter ${name}.`)
    const rows = query.run(resolved, this)
    return { columns: query.columns, rows: rows.slice(0, this.queryMaxRows), truncated: rows.length > this.queryMaxRows }
  }

  private queryFailure(error: unknown, index?: number): Response {
    if (error instanceof FakeQueryError) {
      return this.error(error.status, error.code, error.message, [{ rule: error.rule, message: error.message, ...(error.atom ? { atom: error.atom } : {}), ...(index === undefined ? {} : { index }) }])
    }
    throw error
  }

  private read_(request: RecordedRequest): Response {
    const queries = (request.body as { queries: Array<{ id: string; params?: QueryParams }> }).queries
    this.reads.push(queries)
    // All in the same snapshot: nothing is written while they are answered (here everything is synchronous).
    const results: unknown[] = []
    for (const [index, query] of queries.entries()) {
      try {
        results.push({ id: query.id, ...this.execute(query.id, query.params) })
      } catch (error) {
        return this.queryFailure(error, index)
      }
    }
    const etag = `"${this.seq}-${JSON.stringify(results).length}"`
    if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } })
    return this.json(200, { etag, results }, { ETag: etag })
  }

  private stream(request: RecordedRequest, signal?: AbortSignal): Response {
    this.streams.push({ lastEventId: request.headers.get('Last-Event-ID'), token: (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '') })
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.controllers.add(controller)
        // An initial comment makes the body start to flow, like the engine's stream.
        controller.enqueue(this.encoder.encode(': connected\n\n'))
        signal?.addEventListener('abort', () => {
          this.controllers.delete(controller)
          try {
            controller.error(new DOMException('aborted', 'AbortError'))
          } catch {
            // already closed
          }
        })
      },
    })
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
  }

  // — records —
  /** The base type of a field: its own, or that of the `field-type` atom it declares. */
  private baseOf(field: FieldRule): string {
    const atom = this.atoms.find((a) => a.kind === 'field-type' && a.id === field.type)
    return (atom?.definition as { base?: string } | undefined)?.base ?? field.type
  }

  /** The declaration of a field with the rules of its `field-type` atom, or `null` if it does not exist. */
  private fieldRule(screenId: string, name: string): FieldRule | null {
    const screen = this.atoms.find((a) => a.kind === 'screen' && a.id === screenId)?.definition as unknown as ScreenDefinition | undefined
    const field = screen?.fields?.find((f) => f.name === name)
    return field ? this.effective(field) : null
  }

  private effective(field: FieldRule): FieldRule {
    const atom = this.atoms.find((a) => a.kind === 'field-type' && a.id === field.type)
    if (!atom) return field
    const { base, id: _id, kind: _kind, title: _title, description: _description, ...rules } = atom.definition as unknown as Record<string, unknown>
    return { ...rules, ...field, type: String(base) } as FieldRule
  }

  /** The stored value of a file field: what it already had and what was just linked. */
  private stored(field: FieldRule, v: unknown): unknown {
    return isFileFieldType(this.baseOf(field)) ? this.files.link((v ?? []) as FileEntry[]) : v
  }

  private label(screenId: string, id: number): string | null {
    const screen = this.screen(screenId)
    const row = (this.tables[screen.table!] ?? []).find((x) => x.id === id)
    if (!row) return null
    return (screen.list?.columns.includes('name') ? row.name : row.title) as string
  }

  private read(screen: ScreenDefinition, row: Row, denied: string[] = []): Json {
    const out: Json = { id: row.id, created_at: row.created_at, updated_at: row.updated_at, created_by: row.created_by, updated_by: row.updated_by }
    for (const field of screen.fields ?? []) {
      if (denied.includes(field.name)) continue
      const v = row[field.name]
      if (field.type === 'relation') out[field.name] = typeof v === 'number' ? { id: v, label: this.label(field.relation!.screen, v) } : null
      else if (field.type === 'multi_relation') out[field.name] = ((v as number[] | undefined) ?? []).map((x) => ({ id: x, label: this.label(field.relation!.screen, x) }))
      else if (isFileFieldType(this.baseOf(field))) out[field.name] = v ?? []
      else out[field.name] = v ?? null
    }
    return out
  }

  private text(screen: ScreenDefinition, row: Row, name: string): string {
    const field = (screen.fields ?? []).find((f) => f.name === name)
    const v = row[name]
    if (field?.type === 'relation' && typeof v === 'number') return this.label(field.relation!.screen, v) ?? ''
    return v === undefined || v === null ? '' : String(v)
  }

  private isRelation(screen: ScreenDefinition, name: string): boolean {
    return (screen.fields ?? []).some((f) => f.name === name && f.type === 'relation')
  }

  private matches(screen: ScreenDefinition, row: Row, condition: { field: string; op: string; value?: unknown; value2?: unknown }): boolean {
    const joined = this.joins(screen).find((j) => j.column.name === condition.field)
    const raw = joined ? joined.valueOf(row) : condition.field === 'id' ? row.id : row[condition.field]
    const text = joined ? String(raw ?? '') : this.text(screen, row, condition.field)
    const v = String(condition.value ?? '')
    switch (condition.op) {
      case 'contains': return text.toLowerCase().includes(v.toLowerCase())
      case 'not_contains': return !text.toLowerCase().includes(v.toLowerCase())
      // A relation is compared by its label; with a number, by the id it points to.
      case 'eq': return typeof condition.value === 'string' && this.isRelation(screen, condition.field) ? text === v : String(raw ?? '') === v
      case 'ne': return String(raw ?? '') !== v
      case 'empty': return raw === undefined || raw === null || raw === ''
      case 'not_empty': return !(raw === undefined || raw === null || raw === '')
      case 'gt': return Number(raw) > Number(condition.value)
      case 'lt': return Number(raw) < Number(condition.value)
      case 'gte': return String(raw ?? '') >= v
      case 'lte': return String(raw ?? '') <= v
      case 'validity': return matchesValidity((screen.fields ?? []).find((f) => f.name === condition.field), raw, condition.value, this.today)
      case 'between': return String(raw ?? '') >= v && String(raw ?? '') <= String(condition.value2 ?? '')
      default: return true
    }
  }

  /** The conditions and ordering that the contract does not allow on location, reading, bluetooth, serial and file field types. */
  private unfit(screen: ScreenDefinition, filter: Array<{ field: string; op: string }>, order: string | null): Response | null {
    const base = (name: string) => {
      const field = (screen.fields ?? []).find((f) => f.name === name)
      return field ? this.baseOf(field) : 'text'
    }
    const bad = (field: string, message: string) => this.error(400, 'bad_request', message, [{ field, rule: 'type', message }])
    const noFilter = filter.find((c) => ['location', 'reading', 'bluetooth', 'serial'].includes(base(c.field)) || isFileFieldType(base(c.field)))
    if (noFilter) return bad(noFilter.field, `The field ${noFilter.field} takes no condition.`)
    const column = (order ?? '').replace(/^-/, '')
    if (base(column) === 'location' || isFileFieldType(base(column))) return bad(column, `The list cannot be ordered by ${column}.`)
    return null
  }

  private list(entry: AtomEntry, screen: ScreenDefinition, table: string, query: URLSearchParams): Response {
    this.today = query.get('today') ?? localDay()
    const joins = this.joins(screen)
    const hiddenJoins = joins.filter((j) => !j.needs.every((ref) => this.atoms.every((a) => a.granted || a.ref !== ref) && !this.isDenied(ref)))
    const shownJoins = joins.filter((j) => !hiddenJoins.includes(j))
    const denied = [...this.deniedFields(entry), ...hiddenJoins.map((j) => j.column.name)]
    let rows = [...(this.tables[table] ?? [])]
    const detail = query.get('detail') ? (JSON.parse(query.get('detail')!) as DetailOf) : null
    if (detail) {
      const parent = this.atoms.find((a) => a.kind === 'screen' && a.id === detail.screen)?.definition as unknown as ScreenDefinition | undefined
      if (!parent?.details?.some((d) => d.screen === entry.id && d.by === detail.by)) return this.error(400, 'bad_request', 'That screen declares no such detail.', [{ rule: 'unknown_detail', message: 'Not declared.' }])
      rows = rows.filter((r) => r[detail.by] === detail.record)
    }
    const near = query.get('near') ? (JSON.parse(query.get('near')!) as Near) : null
    if (near && query.get('order')) return this.error(400, 'bad_request', 'near does not go with order.', [{ rule: 'near_with_order', message: 'Not together.' }])
    // What is denied does not show up another way: neither a fixed filter, nor the caller's filter or ordering.
    const fixed = (screen.list?.filter ?? []) as Array<{ field: string }>
    const fixedHit = fixed.find((c) => denied.includes(c.field))
    if (fixedHit) return this.denial(`field:${entry.id}.${fixedHit.field}`, `The list uses the denied field ${fixedHit.field}.`, 'fixed_filter_denied_field', fixedHit.field)
    const sent = query.get('filter') ? (JSON.parse(query.get('filter')!) as Array<{ field: string }>) : []
    const sentHit = sent.find((c) => denied.includes(c.field)) ?? (denied.includes((query.get('order') ?? '').replace(/^-/, '')) ? { field: (query.get('order') ?? '').replace(/^-/, '') } : undefined)
    if (sentHit) return this.denial(`field:${entry.id}.${sentHit.field}`, `You are not allowed to use the field ${sentHit.field}.`, 'denied', sentHit.field)
    const unfit = this.unfit(screen, sent as Array<{ field: string; op: string }>, query.get('order'))
    if (unfit) return unfit
    for (const c of fixed as FakeCondition[]) rows = rows.filter((r) => this.matches(screen, r, c))
    const search = query.get('search')?.trim()
    if (search) {
      const byId = /^#(\d+)$/.exec(search)
      const fields = (screen.list?.search ?? []).filter((f) => !denied.includes(f))
      rows = byId ? rows.filter((r) => r.id === Number(byId[1])) : fields.length === 0 ? rows : rows.filter((r) => fields.some((f) => this.text(screen, r, f).toLowerCase().includes(search.toLowerCase())))
    }
    const filter = query.get('filter')
    if (filter) for (const c of JSON.parse(filter) as Array<{ field: string; op: string }>) rows = rows.filter((r) => this.matches(screen, r, c))
    const declared = screen.list?.order && !denied.includes(screen.list.order.column) ? `${screen.list.order.dir === 'asc' ? '' : '-'}${screen.list.order.column}` : '-id'
    const order = query.get('order') ?? declared
    const desc = order.startsWith('-')
    const column = desc ? order.slice(1) : order
    const orderJoin = joins.find((j) => j.column.name === column)
    rows.sort((a, b) => {
      const x = (orderJoin ? orderJoin.valueOf(a) : a[column]) as string | number | undefined
      const y = (orderJoin ? orderJoin.valueOf(b) : b[column]) as string | number | undefined
      const cmp = x === y ? 0 : (x ?? '') < (y ?? '') ? -1 : 1
      return desc ? -cmp : cmp
    })
    const byDistance = near ? nearRows(rows, near) : null
    if (byDistance) rows = byDistance.rows
    const limit = Number(query.get('limit') ?? 20)
    const offset = query.get('cursor') ? Number(atob(query.get('cursor')!)) : 0
    const page = rows.slice(offset, offset + limit)
    const totals: Record<string, string> = {}
    for (const name of (screen.list?.totals ?? []).filter((n) => !denied.includes(n))) totals[name] = rows.reduce((sum, r) => sum + Number(r[name] ?? 0), 0).toFixed(2)
    return this.json(200, {
      columns: (screen.list?.columns ?? []).filter((c) => !denied.includes(c)),
      records: page.map((r) => ({ ...this.read(screen, r, denied), ...Object.fromEntries(shownJoins.map((j) => [j.column.name, j.valueOf(r)])) })),
      total: rows.length,
      totals,
      denied_fields: denied,
      join_columns: shownJoins.filter((j) => (screen.list?.columns ?? []).includes(j.column.name)).map((j) => j.column),
      hierarchy: screen.list?.hierarchy && !denied.includes(screen.list.hierarchy) ? screen.list.hierarchy : null,
      ...(byDistance ? { distances: byDistance.distances } : {}),
      next_cursor: offset + limit < rows.length ? btoa(String(offset + limit)) : null,
    })
  }

  private joins(screen: ScreenDefinition) {
    if (!screen.joins) return []
    return joinsOf(screen, new Map(this.atoms.filter((a) => a.kind === 'screen').map((a) => [a.id, a])), this.tables)
  }

  private isDenied(ref: string): boolean {
    return this.atoms.some((a) => ((a.denied ?? []) as string[]).includes(ref))
  }

  /** The pending counts of each screen that declares them, as the engine would count them for the caller. */
  private home(query: URLSearchParams): Response {
    if (this.homeFailure) return this.error(this.homeFailure.status, this.homeFailure.code, this.homeFailure.message)
    this.today = query.get('today') ?? localDay()
    const pending = this.atoms.flatMap((entry) => {
      const screen = entry.kind === 'screen' ? (entry.definition as unknown as ScreenDefinition | null) : null
      if (!screen?.pending || screen.hidden || !entry.granted || this.deniedFields(entry).includes(screen.pending.field)) return []
      const filter = pendingFilter(screen.pending)
      const all = [...((screen.list?.filter ?? []) as FakeCondition[]), ...filter]
      const count = (this.tables[screen.table!] ?? []).filter((r) => all.every((c) => this.matches(screen, r, c))).length
      return [{ screen: entry.id, title: typeof screen.title === 'string' ? screen.title : (screen.title.en ?? entry.id), count: this.uncounted.has(entry.id) ? null : count, filter }]
    })
    return this.json(200, { ...accessesOf(this.atoms), pending })
  }

  private logo(): Response {
    const { logo } = this.brand
    if (!logo || !this.brandLogo) return this.error(404, 'not_found', 'There is no logo.')
    return new Response(this.brandLogo as BodyInit, { status: 200, headers: { 'Content-Type': logo.type, 'X-Content-Type-Options': 'nosniff' } })
  }

  /** A screen's layout: reading it, saving the owner's and removing it. */
  private layout(request: RecordedRequest, id: string): Response {
    if (this.layoutFailure) return this.error(this.layoutFailure.status, this.layoutFailure.code, this.layoutFailure.message)
    const entry = this.atoms.find((a) => a.kind === 'screen' && a.id === id)
    const screen = entry?.definition as unknown as ScreenDefinition | undefined
    if (!entry || !screen || screen.view === 'custom') return this.error(404, 'not_found', `No capture screen ${id}.`)
    if (!entry.granted) return this.denial(entry.ref, `You are not allowed to use ${id}.`)
    if (request.method !== 'GET') {
      if (!this.canArrange) return this.error(403, 'permission_denied', 'Only the owner arranges a screen.', [{ rule: 'owner_only', message: 'Only the owner arranges a screen.' }])
      const owner = { ...this.ownerLayouts[id] }
      if (request.method === 'PUT') {
        const parts = request.body as LayoutParts
        const problems = layoutProblems(screen, parts)
        if (problems.length > 0) return this.error(422, 'validation_failed', 'The layout breaks a rule.', problems)
        for (const part of ['form', 'list'] as const) if (parts[part]) owner[part] = { blocks: parts[part], changed_at: new Date(0).toISOString() }
      } else {
        const part = request.query.get('part') as LayoutPart | null
        for (const name of part ? [part] : (['form', 'list'] as const)) delete owner[name]
      }
      this.ownerLayouts[id] = owner
      if (this.autoNotify) this.notify({ tables: [], atoms_changed: true })
    }
    const unseen = this.atoms.filter((a) => a.kind === 'screen' && !a.granted).map((a) => `detail.${a.id}`)
    return this.json(200, layoutOf(screen, this.ownerLayouts[id], this.canArrange, new Set([...this.deniedFields(entry), ...unseen])))
  }

  private validate(screen: ScreenDefinition, values: Json, partial: boolean, before: Json = {}): Json[] {
    const details: Json[] = []
    const fail = (field: FieldRule, rule: string, message: string) => details.push({ atom: `field:${screen.id}.${field.name}`, field: field.name, rule, message })
    for (const name of Object.keys(values)) if (!(screen.fields ?? []).some((f) => f.name === name)) details.push({ field: name, rule: 'unknown_field', message: `Unknown field ${name}.` })
    for (const declared of screen.fields ?? []) {
      const field = this.effective(declared)
      const sent = field.name in values
      if (!sent && partial) continue
      const v = values[field.name]
      const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
      if (empty) {
        if (field.required && (sent || !partial) && field.default === undefined) fail(field, 'required', `${field.name} is required.`)
        else if (field.required && sent) fail(field, 'required', `${field.name} is required.`)
        continue
      }
      switch (field.type) {
        case 'text':
          if (field.max && String(v).length > field.max) fail(field, 'max_length', `${field.name} has at most ${field.max} characters.`)
          break
        case 'choice':
          if (!(field.options ?? []).includes(String(v))) fail(field, 'one_of', `${field.name} must be one of: ${(field.options ?? []).join(', ')}.`)
          break
        case 'integer':
          if (typeof v !== 'number' || !Number.isInteger(v)) fail(field, 'number', `${field.name} must be a whole number.`)
          else if (field.min !== undefined && v < field.min) fail(field, 'min', `${field.name} must be at least ${field.min}.`)
          else if (field.max !== undefined && v > field.max) fail(field, 'max', `${field.name} must be at most ${field.max}.`)
          break
        case 'decimal': {
          const text = String(v)
          if (!/^-?\d+(\.\d+)?$/.test(text)) fail(field, 'number', `${field.name} must be a number.`)
          else if ((text.split('.')[1]?.length ?? 0) > (field.decimals ?? 2)) fail(field, 'decimals', `${field.name} allows ${field.decimals ?? 2} decimals.`)
          else if (field.min !== undefined && Number(text) < field.min) fail(field, 'min', `${field.name} must be at least ${field.min}.`)
          break
        }
        case 'date':
          if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) fail(field, 'date', `${field.name} must be a date YYYY-MM-DD.`)
          break
        case 'datetime':
          if (Number.isNaN(new Date(String(v)).getTime()) || !/(Z|[+-]\d{2}:\d{2})$/.test(String(v))) fail(field, 'datetime', `${field.name} must be a date and time with its offset.`)
          break
        case 'boolean':
          if (typeof v !== 'boolean') fail(field, 'type', `${field.name} must be true or false.`)
          break
        case 'relation':
          if (this.label(field.relation!.screen, Number(v)) === null) fail(field, 'relation_not_found', `Record ${String(v)} does not exist.`)
          break
        case 'currency': {
          const text = String(v)
          if (!/^-?\d+(\.\d+)?$/.test(text)) fail(field, 'number', `${field.name} must be an amount.`)
          else if ((text.split('.')[1]?.length ?? 0) > 2) fail(field, 'decimals', `${field.name} allows 2 decimals.`)
          else if (text.replace(/^-/, '').split('.')[0]!.replace(/^0+/, '').length > 12) fail(field, 'max', `${field.name} is too large.`)
          break
        }
        case 'code':
          if (!checkCode(String(v), field.formats).ok) fail(field, 'invalid_code', `${field.name} is not a valid code.`)
          break
        case 'link':
          if (!parseLink(v)) fail(field, 'invalid_link', `${field.name} must be a link that starts with https://.`)
          break
        case 'nfc':
          if (nfcText(String(v)) === null) fail(field, 'invalid_nfc', `${field.name} does not fit in a tag.`)
          break
        case 'location':
          if (!parseLocation(v)) fail(field, 'invalid_location', `${field.name} must be latitude,longitude.`)
          break
        case 'reading':
          if (!parseReading(String(v), field.measure)?.fits) fail(field, 'invalid_reading', `${field.name} is not a reading.`)
          break
        case 'bluetooth':
        case 'serial':
          if (!parseDeviceValue(String(v))) fail(field, `invalid_${field.type}`, `${field.name} is not a ${field.type} value.`)
          break
        case 'file':
        case 'photo':
        case 'video':
        case 'audio':
        case 'scan': {
          const bad = this.files.check(screen.id, field, v, (before[field.name] ?? []) as FileValue[])
          if (bad) fail(field, bad.rule, bad.message)
          break
        }
        case 'multi_relation':
          if (!Array.isArray(v) || (v as number[]).some((x) => this.label(field.relation!.screen, x) === null)) fail(field, 'relation_not_found', 'Some records do not exist.')
          break
      }
    }
    return details
  }

  /** Saving with `VillApps-Proposal`: the proposal must still be there and ends once saved. */
  private saveProposed(request: RecordedRequest, write: () => Response): Response {
    const gone = this.ai.refuseProposal(request)
    if (gone) return gone instanceof Response ? gone : this.json(gone.status, gone.body)
    const response = write()
    if (response.ok) this.ai.settleProposal(request)
    return response
  }

  /** Saving with `VillApps-Live-Request`: the request must be fulfillable and is attended once saved. */
  private saveLive(request: RecordedRequest, screen: string, record: number | null, write: () => Response): Response {
    const refused = this.live.refuseLive(request, screen, record)
    if (refused) return this.json(refused.status, refused.body)
    const response = write()
    if (response.ok) this.live.settleLive(request, record ?? this.lastInserted)
    return response
  }

  /** A creation with its `Idempotency-Key`: the same key does not create another record. */
  private createOnce(request: RecordedRequest, write: () => Response): Response {
    const key = request.headers.get('Idempotency-Key')
    if (!key) return write()
    if (this.creations.has(key)) return this.error(409, 'conflict', 'Already created.', [{ rule: 'already_created', message: 'Already created.', record: this.creations.get(key)! }])
    const response = write()
    if (response.ok) this.creations.set(key, this.lastInserted)
    return response
  }

  private create(entry: AtomEntry, screen: ScreenDefinition, table: string, values: Json): Response {
    const refused = this.refuseAction(entry, 'create') ?? this.refuseFields(entry, Object.keys(values))
    if (refused) return refused
    const details = this.validate(screen, values, false)
    if (details.length > 0) return this.error(422, 'validation_failed', 'Some values do not fit their fields.', details)
    const row: Json = {}
    for (const field of screen.fields ?? []) {
      const v = field.name in values ? values[field.name] : field.default
      if (v !== undefined && v !== null && v !== '') row[field.name] = this.stored(field, v)
    }
    const created = this.insert(table, { ...row, created_by: 'owner', updated_by: 'owner', created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    this.lastInserted = created.id as number
    this.personWrote(entry.id, 'create', created.id)
    if (this.autoNotify) this.notify({ tables: [table] })
    return this.json(201, this.envelope(entry, screen, created))
  }

  private update(entry: AtomEntry, screen: ScreenDefinition, table: string, row: Row, body: { values: Json; expect_updated_at?: string }): Response {
    const refused = this.refuseAction(entry, 'edit') ?? this.refuseFrozen(entry, screen, row) ?? this.refuseFields(entry, Object.keys(body.values))
    if (refused) return refused
    if (body.expect_updated_at && body.expect_updated_at !== row.updated_at) return this.error(412, 'precondition_failed', 'The record changed since you read it.', [{ rule: 'stale', message: 'Changed since.' }])
    const details = this.validate(screen, body.values, true, row)
    if (details.length > 0) return this.error(422, 'validation_failed', 'Some values do not fit their fields.', details)
    for (const [k, v] of Object.entries(body.values)) {
      if (v === null || v === '') delete row[k]
      else row[k] = this.stored((screen.fields ?? []).find((f) => f.name === k)!, v)
    }
    row.updated_at = new Date(Date.now() + this.tick()).toISOString()
    row.updated_by = 'owner'
    this.personWrote(entry.id, 'update', row.id)
    if (this.autoNotify) this.notify({ tables: [table] })
    return this.json(200, this.envelope(entry, screen, row))
  }

  // — export —
  /** Every export that arrived: of what, and with what body. */
  exported: Array<{ list: string; body: ListExport } | { query: string; body: QueryExport }> = []
  /** While it has a value, exporting answers that error. */
  exportFailure: { status: number; code: ErrorCode; rule: string; message: string } | null = null

  private exportRoute(request: RecordedRequest, what: 'screens' | 'queries', id: string): Response {
    if (what === 'screens') {
      const entry = this.atoms.find((a) => a.id === id && a.kind === 'screen')
      if (!entry) return this.error(404, 'not_found', `Unknown screen ${id}`)
      if (!entry.granted) return this.denial(entry.ref, `You are not allowed to use ${id}.`)
      const screen = entry.definition as unknown as ScreenDefinition
      const refused = this.refuseExport(entry)
      if (request.method === 'GET') {
        const queries = (screen.exports ?? []).filter((q) => this.atoms.some((a) => a.id === q && a.kind === 'query' && a.granted))
        return this.json(200, { screen: id, allowed: !refused, formats: screen.view === 'custom' && !screen.exports?.length ? [] : ['csv', 'xlsx'], queries: refused ? [] : queries })
      }
      if (refused) return refused
      if (screen.view === 'custom') return this.error(404, 'not_found', `The screen ${id} has no list.`)
      const body = request.body as ListExport
      const params = new URLSearchParams({ limit: '1000000' })
      if (body.search) params.set('search', body.search)
      if (body.filter?.length) params.set('filter', JSON.stringify(body.filter))
      if (body.order) params.set('order', body.order)
      if (body.near) params.set('near', JSON.stringify(body.near))
      if (body.detail) params.set('detail', JSON.stringify(body.detail))
      if (body.today) params.set('today', body.today)
      const listed = this.list(entry, screen, screen.table!, params)
      const page = this.bodies.get(listed) as { columns: string[]; records: Json[] }
      if (!listed.ok) return listed
      this.exported.push({ list: id, body })
      const columns = body.columns ?? page.columns
      const label = (name: string) => localText(screen.fields?.find((f) => f.name === name)?.label ?? name)
      return this.exportAnswer(body.format, localText(screen.title), columns.map(label), page.records.map((r) => columns.map((c) => plain(r[c]))))
    }
    const body = request.body as QueryExport
    const entry = this.atoms.find((a) => a.id === body.screen && a.kind === 'screen')
    if (!entry) return this.error(404, 'not_found', `Unknown screen ${body.screen}`)
    const refused = this.refuseExport(entry)
    if (refused) return refused
    if (!(entry.definition as unknown as ScreenDefinition).exports?.includes(id)) return this.denial(`action:${entry.id}.export`, `The screen does not export ${id}.`, 'export_query_not_listed')
    try {
      const out = this.execute(id, body.params)
      this.exported.push({ query: id, body })
      return this.exportAnswer(body.format, id, out.columns.map((c) => c.name), out.rows.map((r) => r.map(plain)))
    } catch (error) {
      return this.queryFailure(error)
    }
  }

  private refuseExport(entry: AtomEntry): Response | null {
    if (this.exportFailure) return this.error(this.exportFailure.status, this.exportFailure.code, this.exportFailure.message, [{ rule: this.exportFailure.rule, message: this.exportFailure.message }])
    const ref = `action:${entry.id}.export`
    return entry.denied?.includes(ref as never) ? this.denial(ref, `You are not allowed to export ${entry.id}.`) : null
  }

  /** The fake file: always comma-separated text (the real one, with its rules, is written by the engine). */
  private exportAnswer(format: 'csv' | 'xlsx', title: string, head: string[], rows: string[][]): Response {
    const name = `${title}.${format}`
    return new Response([head, ...rows].map((r) => r.join(',')).join('\r\n'), {
      status: 200,
      headers: { 'Content-Type': format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="export.${format}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'VillApps-Rows': String(rows.length) },
    })
  }

  // — loads —
  /** Every file that was uploaded for a load. */
  loadUploads: Array<{ load: string; upload: string; name: string; bytes: number }> = []
  loadRuns: Array<{ load: string; input: { upload?: string; note?: string }; steps: Array<Partial<LoadRun>>; run: LoadRun }> = []
  loadPreviews: Array<{ load: string; input: LoadInput }> = []
  private loadDefs = new Map<string, { def: FakeLoadDefinition; answer: FakeLoadAnswer; settings: LoadSettings }>()

  /** Registers a load (its atom, granted) and what it answers. */
  defineLoad(def: FakeLoadDefinition, answer: FakeLoadAnswer = {}): void {
    this.loadDefs.set(def.id, { def, answer, settings: this.loadDefs.get(def.id)?.settings ?? {} })
    const entry = atomEntry({
      kind: 'load',
      id: def.id,
      ref: `load:${def.id}` as AtomEntry['ref'],
      file: `app/loads/${def.id.split('.')[1]}/load.json`,
      definition: { kind: 'load', id: def.id, title: def.title ?? def.id, source: { file_pattern: def.pattern ?? '*.xlsx' }, target: { screen: def.screen, mode: def.mode, ...(def.key ? { key: def.key } : {}) }, columns: [] } as never,
    })
    this.atoms = [...this.atoms.filter((a) => a.id !== def.id || a.kind !== 'load'), entry]
  }

  private readonly uploadTransport: UploadTransport = async (url, headers, body, { onProgress, signal }) => {
    const at = new URL(url)
    if (headers.Authorization !== `Bearer ${this.token}`) return this.error(401, 'unauthenticated', 'Missing or wrong session.')
    onProgress?.(0, body.size)
    await Promise.resolve()
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    onProgress?.(body.size, body.size)
    const load = decodeURIComponent(/\/loads\/([^/]+)\/uploads$/.exec(at.pathname)![1]!)
    const name = at.searchParams.get('name') ?? ''
    if (!/\.(csv|txt|tsv|xlsx)$/i.test(name)) return this.error(400, 'bad_request', `The file ${name} cannot be loaded.`, [{ rule: 'load_upload_name_invalid', message: `The file ${name} cannot be loaded.` }])
    const upload = String(this.loadUploads.length + 1).padStart(32, '0')
    this.loadUploads.push({ load, upload, name, bytes: body.size })
    return this.json(201, { upload, name, bytes: body.size, expires_at: '2026-11-28T11:00:00Z' })
  }

  private screenTitle(id: string): string {
    const screen = this.atoms.find((a) => a.kind === 'screen' && a.id === id)?.definition as unknown as ScreenDefinition | undefined
    return screen ? localText(screen.title) : (this.loadScreenTitles[id] ?? id)
  }

  /** The title that the engine gives for a screen that the page does not see. */
  loadScreenTitles: Record<string, string> = {}

  private loadBody(id: string): Load {
    const { def, answer, settings } = this.loadDefs.get(id)!
    const own = this.loadRuns.filter((r) => r.load === id)
    const busy = this.loadRuns.find((r) => r.run.screen === def.screen && ['reading', 'simulating', 'awaiting_confirmation', 'applying'].includes(r.run.state))
    // What the license does not allow: it can still be seen and tested, not run.
    const rule = this.atoms.find((a) => a.kind === 'load' && a.id === id)?.license_rule
    const missing = [...(rule ? [{ atom: `load:${id}`, rule, message: rule } as Load['missing'][number]] : []), ...(answer.missing ?? [])]
    return {
      id, ref: `load:${id}`, title: def.title ?? id, description: def.description ?? null, screen: def.screen, screen_title: this.screenTitle(def.screen), mode: def.mode, key: def.key ?? [], file_pattern: settings.source?.file_pattern ?? def.pattern ?? '*.xlsx',
      using_last_valid: false, runnable: missing.length === 0, missing, ...(rule ? { previewable: (answer.missing ?? []).length === 0 } : {}), confirms: answer.confirms ?? false, file: answer.file ?? null, settings: Object.keys(settings).length > 0,
      in_progress: busy ? { load: busy.load, run: busy.run.id, state: busy.run.state, since: busy.run.started_at } : null,
      last_run: own.at(-1)?.run ?? null,
    } as Load
  }

  private problem(status: number, code: ErrorCode, p: FakeLoadProblem): Response {
    const message = p.message ?? p.rule
    return this.error(status, code, message, [{ rule: p.rule, message, ...(p.field ? { field: p.field } : {}), ...(p.options ? { options: p.options } : {}) }])
  }

  private loadRoute(request: RecordedRequest, rest: string): Response {
    const { method } = request
    if (rest === 'loads' && method === 'GET') return this.json(200, { loads: [...this.loadDefs.keys()].filter((id) => this.atoms.some((a) => a.kind === 'load' && a.id === id && (a.granted || a.license_rule === 'license_read_only' || a.license_rule === 'license_no_seat'))).map((id) => this.loadBody(id)) })
    const m = /^loads\/([^/]+)\/(.+)$/.exec(rest)
    const id = m ? decodeURIComponent(m[1]!) : ''
    const found = this.loadDefs.get(id)
    if (!m || !found) return this.error(404, 'not_found', `There is no load "${id}".`)
    const { def, answer } = found
    const tail = m[2]!
    if (tail.startsWith('uploads/') && method === 'DELETE') {
      this.loadUploads = this.loadUploads.filter((u) => u.upload !== tail.slice(8))
      return new Response(null, { status: 204 })
    }
    if (tail === 'preview' && method === 'POST') {
      const input = (request.body ?? {}) as LoadInput
      if (input.settings && this.me.group !== 'owner' && this.me.group !== 'admins') return this.denial(`load:${id}`, 'Only whoever may save the settings may try them.')
      this.loadPreviews.push({ load: id, input })
      const given = typeof answer.preview === 'function' ? answer.preview(input) : (answer.preview ?? {})
      if ('rule' in given) return this.problem(422, 'validation_failed', given as FakeLoadProblem)
      const preview: LoadPreview = {
        file: answer.file ?? { name: 'data.xlsx', origin: 'data', bytes: 1, modified_at: null }, sheet: null, headings: [], columns: [], rows: [], rejects: [], reject_groups: [], counts: { read: 0, dropped: 0 },
        table_rows: 0, warnings: [], suggestions: [], ...(given as Partial<LoadPreview>),
      }
      return this.json(200, preview)
    }
    if (tail === 'settings') {
      if (method === 'PUT') found.settings = request.body as LoadSettings
      return this.json(200, { settings: found.settings, declared: answer.declared ?? {}, saved_by: null, saved_at: null })
    }
    if (tail === 'runs' && method === 'GET') return this.json(200, { runs: this.loadRuns.filter((r) => r.load === id).map((r) => r.run).reverse(), next_cursor: null })
    if (tail === 'runs' && method === 'POST') {
      if (answer.runProblem) return this.problem(409, 'conflict', answer.runProblem)
      const unlicensed = this.loadBody(id).missing.find((m) => m.message)
      if (unlicensed) return this.denial(unlicensed.atom, unlicensed.message!, unlicensed.rule)
      const input = (request.body ?? {}) as { upload?: string; note?: string }
      const name = this.loadUploads.find((u) => u.upload === input.upload)
      const run: LoadRun = {
        id: this.loadRuns.length + 1, load: id, screen: def.screen, screen_title: this.screenTitle(def.screen), mode: def.mode, state: 'reading', reason: null, message: null, started_by: 'owner', note: input.note ?? null,
        file: name ? { name: name.name, origin: 'upload', bytes: name.bytes, modified_at: null } : (answer.file ?? null), progress: null, counts: null, reject_groups: [], warnings: [], fingerprint: null, confirmable: false, cancellable: false,
        confirmed_by: null, started_at: '2026-11-28T10:00:00Z', expires_at: null, ended_at: null,
      }
      this.loadRuns.push({ load: id, input, steps: [...(answer.run ?? [{ state: 'done', counts: { read: 1, dropped: 0, rejected: 0, omitted: 0, inserted: 1, updated: 0, repeated: 0, removed: 0 } }])], run })
      return this.json(202, run)
    }
    const one = /^runs\/(\d+)(\/rejects)?$/.exec(tail)
    const held = one ? this.loadRuns.find((r) => r.load === id && r.run.id === Number(one[1])) : undefined
    if (!held) return this.error(404, 'not_found', `No such route ${rest}`)
    if (one![2]) {
      const all = answer.rejects ?? []
      const limit = Number(request.query.get('limit') ?? 100)
      const from = Number(request.query.get('cursor') ?? 0)
      return this.json(200, { rejects: all.slice(from, from + limit), total: all.length, kept: all.length, next_cursor: from + limit < all.length ? String(from + limit) : null })
    }
    const next = held.steps.shift()
    if (next) {
      held.run = { ...held.run, ...next }
      if (!['reading', 'simulating', 'awaiting_confirmation', 'applying'].includes(held.run.state)) held.run.ended_at ??= '2026-11-28T10:01:00Z'
    }
    return this.json(200, held.run)
  }

  /** What the person does in the VillApps screen: confirms (or cancels) a run that is waiting. */
  resolveLoadRun(run: number, change: Partial<LoadRun>): void {
    const held = this.loadRuns.find((r) => r.run.id === run)!
    held.run = { ...held.run, ...change }
  }

  private ticks = 0
  private tick(): number {
    return ++this.ticks
  }
}

/** A value read as it comes out in a file: a relation by its label, empty as blank. */
function plain(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(plain).join('; ')
  if (typeof value === 'object') return String((value as { label?: unknown }).label ?? '')
  return String(value)
}

// — AI steps: the engine's shape —

/** An error of an answer: where (JSON Pointer) and what. */
interface Misfit {
  pointer: string
  message: string
}

/** The log actions that only whoever has full rights sees (contract `keeping.yaml`). */
const FULL_RIGHTS_ACTIONS: ReadonlySet<string> = new Set(['read', 'print', 'purge', 'audit_sealed', 'audit_restored', 'audit_tampered', 'audit_anchor_reset', 'log_changed'])

/** The rules of a run that does not reach the AI (no attempts). */
const UNREACHED = new Set(['denied', 'ai_client_not_chosen', 'ai_client_not_installed', 'ai_step_daily_limit', 'ai_step_busy'])

const DECIMAL = /^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]{1,4})?$/
const INTEGER = /^[+-]?[0-9]{1,19}$/
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))$/

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false
  const days = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return d <= days[m - 1]!
}

/** A value of the parameter grammar (the engine's `param_value`): its text, or the error. */
function paramValue(type: string, v: unknown): { text: string } | { error: string } {
  switch (type) {
    case 'text':
      return typeof v === 'string' && !v.includes('\0') ? { text: v } : { error: 'expected a string' }
    case 'integer':
      if (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) < 9_007_199_254_740_992) return { text: String(v) }
      if (typeof v === 'string' && INTEGER.test(v)) return { text: v.replace(/^\+/, '') }
      return { error: 'expected a whole number' }
    case 'decimal':
      if (typeof v === 'number' && Number.isFinite(v)) return { text: String(v) }
      if (typeof v === 'string' && DECIMAL.test(v.trim())) return { text: v.trim() }
      return { error: 'expected a decimal number' }
    case 'boolean':
      return typeof v === 'boolean' ? { text: String(v) } : { error: 'expected true or false' }
    case 'date': {
      const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null
      return m && validDate(Number(m[1]), Number(m[2]), Number(m[3])) ? { text: v as string } : { error: 'expected a date as YYYY-MM-DD' }
    }
    case 'datetime': {
      const m = typeof v === 'string' ? DATETIME.exec(v) : null
      const n = (i: number) => Number(m?.[i] ?? 0)
      const ok = m && validDate(n(1), n(2), n(3)) && n(4) <= 23 && n(5) <= 59 && n(6) <= 59 && n(7) <= 23 && n(8) <= 59
      return ok ? { text: v as string } : { error: 'expected a date and time as YYYY-MM-DDTHH:MM[:SS[.fff]][Z|±HH:MM]' }
    }
    default:
      return { error: `unknown type ${type}` }
  }
}

/** Checks the caller's input against the step's (the engine's `check_input`); `null` if it is fine. */
function checkAiStepInput(step: FakeAiStepDefinition, given: Record<string, unknown>): { rule: string; name: string; message: string } | null {
  const inputs = step.input ?? []
  const extra = Object.keys(given).find((k) => !inputs.some((i) => i.name === k))
  if (extra !== undefined) return { rule: 'unknown_field', name: extra, message: `the step has no input "${extra}"` }
  for (const i of inputs) {
    const v = given[i.name] ?? null
    const value = v === null ? (i.type === 'record' ? null : (i.default ?? null)) : v
    if (value === null) {
      if (i.required) return { rule: 'param_missing', name: i.name, message: 'required' }
      continue
    }
    if (i.type === 'record') {
      if (!(typeof value === 'number' && Number.isInteger(value) && value >= 1)) {
        return { rule: 'param_type', name: i.name, message: 'expected a record id (a whole number from 1)' }
      }
      continue
    }
    const checked = paramValue(i.type, value)
    if ('error' in checked) return { rule: 'param_type', name: i.name, message: checked.error }
  }
  return null
}

/** The input with the `default`s of those that did not come (what the engine sends to the AI). */
function withDefaults(step: FakeAiStepDefinition, given: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const i of step.input ?? []) {
    const v = given[i.name] ?? (i.type === 'record' ? null : (i.default ?? null))
    if (v !== null) out[i.name] = v
  }
  return out
}

const escapePointer = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1')

/** Checks an answer and leaves it as the engine delivers it (`check_answer`): decimals as text, `null` in the optionals that did not come. */
function checkAiStepAnswer(output: FakeAiStepDefinition['output'], answer: unknown): { output: Record<string, unknown> } | { misfit: Misfit } {
  const miss = (pointer: string, message: string) => ({ misfit: { pointer, message } })
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) return miss('', 'expected a JSON object')
  const obj = answer as Record<string, unknown>
  const extra = Object.keys(obj).find((k) => !(k in output.fields))
  if (extra !== undefined) return miss(`/${escapePointer(extra)}`, 'this field is not in the output; leave it out')
  const out: Record<string, unknown> = {}
  const one = (f: (typeof output.fields)[string], v: unknown, at: string): { value: unknown } | { misfit: Misfit } => {
    switch (f.type) {
      case 'text':
        if (typeof v !== 'string') return miss(at, 'expected a string')
        return [...v].length <= 20_000 && !v.includes('\0') ? { value: v } : miss(at, 'text longer than 20000 characters')
      case 'integer':
        return typeof v === 'number' && Number.isInteger(v) ? { value: v } : miss(at, 'expected a whole number')
      case 'decimal': {
        if (typeof v !== 'number' && typeof v !== 'string') return miss(at, 'expected a decimal number')
        const p = paramValue('decimal', v)
        return 'text' in p ? { value: p.text } : miss(at, p.error)
      }
      case 'boolean':
        return typeof v === 'boolean' ? { value: v } : miss(at, 'expected true or false')
      case 'date':
      case 'datetime': {
        const p = paramValue(f.type, v)
        return 'text' in p ? { value: p.text } : miss(at, p.error)
      }
      case 'choice': {
        const options = f.options ?? []
        return typeof v === 'string' && options.includes(v) ? { value: v } : miss(at, `expected one of: ${options.join(', ')}`)
      }
      default:
        return miss(at, `unknown type ${f.type}`)
    }
  }
  for (const [name, f] of Object.entries(output.fields)) {
    const at = `/${escapePointer(name)}`
    const v = obj[name]
    const required = f.required ?? true
    if (v === undefined || v === null) {
      if (required) return miss(at, 'required')
      out[name] = null
      continue
    }
    if (f.list) {
      if (!Array.isArray(v)) return miss(at, 'expected a list')
      if (v.length > 100) return miss(at, 'more than 100 items')
      const items: unknown[] = []
      for (const [i, x] of v.entries()) {
        const r = one(f, x, `${at}/${i}`)
        if ('misfit' in r) return r
        items.push(r.value)
      }
      out[name] = items
      continue
    }
    const r = one(f, v, at)
    if ('misfit' in r) return r
    out[name] = r.value
  }
  return { output: out }
}

/** The engine's message (in English) for each rule of a step that did not respond: what happened and what to do. */
function aiStepMessage(rule: string, step: string): string {
  const s = `The step "${step}"`
  switch (rule) {
    case 'ai_client_not_chosen':
      return `${s} did not run: no AI is chosen for steps on this engine. The owner chooses one on the engine screen (AI steps).`
    case 'ai_client_not_installed':
      return `${s} did not run: the chosen AI's program is not on this computer. Install it or choose another AI on the engine screen (AI steps).`
    case 'ai_client_not_signed_in':
      return `${s} did not run: the chosen AI is not signed in on this computer. Open it, sign in and try again.`
    case 'ai_client_failed':
      return `${s} did not run: the chosen AI failed to answer. Try again in a moment; if it keeps failing, check on the engine screen (AI steps) that the AI is ready.`
    case 'ai_step_timeout':
      return `${s} ran past its time limit without an answer. Try again in a moment; if it keeps happening, tell the owner: they can check that the AI is ready or give the step more time.`
    case 'ai_step_answer_invalid':
      return `${s} gave no answer with the declared shape after all its attempts; no value is passed on. Try again; if it keeps happening, tell whoever built the app: the step's instructions need adjusting.`
    case 'ai_step_daily_limit':
      return `${s} did not run: the app reached its daily limit of runs (those in the last 24 hours). Try again later, or ask the owner to raise the limit on the engine screen (AI steps).`
    case 'ai_step_busy':
      return `${s} did not run: every slot of the app stayed busy for its time limit. Try again in a moment; if it keeps happening, the owner can allow more runs at a time on the engine screen (AI steps).`
    default:
      return `The AI step "${step}" did not answer (rule ${rule}).`
  }
}

/** The text of a file's title or label: as is if it is text; if it goes by language, the English one or the first. */
/** The field types that an entry admits (the same ones as the engine's). */
const ENTRY_FIELD_TYPES = new Set(['text', 'choice', 'integer', 'decimal', 'date', 'datetime', 'boolean'])

function entryFields(definition: FakeEntryDefinition): string[] {
  return definition.mode === 'hook' ? Object.keys(definition.values ?? {}) : (definition.fields ?? [])
}

/** `36h` or `7d`, in hours. */
function lifeHours(text: string): number {
  return Number(text.slice(0, -1)) * (text.endsWith('d') ? 24 : 1)
}

/** The state of a link: the first that applies of revoked, expired, used and what it had. */
function localText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    const v = o.en ?? Object.values(o)[0]
    if (typeof v === 'string') return v
  }
  return ''
}

/** Checks an input against an action's bounded `input` (types, `required`, `properties`, `enum`, limits); `null` if it fits. */
function checkFunctionInput(schema: Record<string, unknown>, value: unknown, pointer: string): { pointer: string; message: string } | null {
  const fail = (message: string) => ({ pointer, message })
  const types = schema.type === undefined ? null : ([] as unknown[]).concat(schema.type)
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value
  if (types && !types.some((t) => t === kind || (t === 'number' && kind === 'integer'))) return fail(`expected ${types.join(' or ')}`)
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) return fail('not one of the allowed values')
  if (schema.const !== undefined && JSON.stringify(schema.const) !== JSON.stringify(value)) return fail('not the allowed value')
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) return fail(`at least ${schema.minimum}`)
    if (typeof schema.maximum === 'number' && value > schema.maximum) return fail(`at most ${schema.maximum}`)
  }
  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && [...value].length < schema.minLength) return fail(`at least ${schema.minLength} characters`)
    if (typeof schema.maxLength === 'number' && [...value].length > schema.maxLength) return fail(`at most ${schema.maxLength} characters`)
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) return fail(`at least ${schema.minItems} items`)
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return fail(`at most ${schema.maxItems} items`)
    if (schema.items && typeof schema.items === 'object') {
      for (let i = 0; i < value.length; i++) {
        const bad = checkFunctionInput(schema.items as Record<string, unknown>, value[i], `${pointer}/${i}`)
        if (bad) return bad
      }
    }
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>
    const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>
    for (const name of (schema.required ?? []) as string[]) if (!(name in obj)) return { pointer: `${pointer}/${name}`, message: 'required' }
    for (const [name, v] of Object.entries(obj)) {
      if (name in props) {
        const bad = checkFunctionInput(props[name]!, v, `${pointer}/${name}`)
        if (bad) return bad
      } else if (schema.additionalProperties === false) return { pointer: `${pointer}/${name}`, message: 'not allowed' }
    }
  }
  return null
}
