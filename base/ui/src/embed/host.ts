import { EngineClient, type AppInfo, type EngineInfo } from '../../../sdk'

// The page inside another app (a phone): a single custom screen, report or panel in an isolated web view, with no network,
// no storage and no engine session. Everything it asks for goes out through `EmbedHost.send`; whoever hosts it supplies the session.

/** The version of this agreement with whoever hosts the page. */
export const EMBED_VERSION = 1

export interface EmbedRequest {
  method: string
  /** `/v1/apps/<app>/…`, with its query. */
  path: string
  headers: Record<string, string>
  body: string | null
  /** The response is bytes: it is returned as base64. */
  binary: boolean
}

export interface EmbedResponse {
  status: number
  headers: Record<string, string>
  /** Text, or base64 if `binary`. */
  body: string
  binary?: boolean
}

export type EmbedState = { state: 'ready' } | { state: 'failed'; message: string } | { state: 'missing' }

export interface EmbedHost {
  /** What `listApps` would return for this app. */
  app: AppInfo
  /** What `GET /v1` would return. */
  engine: EngineInfo
  language: string
  kind: 'screen' | 'panel'
  /** The atom's id, e.g. `app.overview`. */
  screen: string
  /** Only in a panel: the chosen records. */
  ids?: number[]
  /** Rejected when there is no connection. */
  send(request: EmbedRequest): Promise<EmbedResponse>
  onState?(state: EmbedState): void
}

export interface EmbedHandle {
  refresh(): void
  setIds(ids: number[]): void
  unmount(): void
}

/**
 * What the page can use inside a phone: read, write records and run actions with code. What is not
 * here is removed from `capabilities` before the interface sees it, and so it does not offer it: export, loads, sources,
 * devices, engine screens, live capture, notices, map background, change flow, log, and whatever is not known.
 * - `files`: read files. Uploading them is closed off by `EngineState.embedded`.
 * - `screen-pieces`: with `creations`, the key by which a repeated create does not make another record. The reads it also
 *   opens (home page, brand, layout) are done by the shell, which is not mounted here.
 */
export const EMBED_CAPABILITIES: readonly string[] = [
  'records', 'batch', 'queries', 'read', 'grants', 'files', 'field-types-2', 'creations', 'screen-pieces', 'functions', 'me', 'languages-6', 'page-phone',
]

export function embedEngine(engine: EngineInfo): EngineInfo {
  return { ...engine, capabilities: engine.capabilities.filter((name) => EMBED_CAPABILITIES.includes(name)) }
}

/** How many chosen records a panel reads, at most. */
export const EMBED_MAX_IDS = 100
export const chosenIds = (ids: readonly number[] = []): number[] => [...new Set(ids)].slice(0, EMBED_MAX_IDS)

/** Both are set by whoever hosts the page: what the page says does not count. */
const HOST_HEADERS = new Set(['authorization', 'villapps-via'])
/** Statuses whose response carries no body. */
const NO_BODY = new Set([204, 205, 304])
/** The reads that answer with bytes: a file and its thumbnail (`sdk/files.ts`). */
const BYTES = /^\/v1\/apps\/[^/]+\/files\/[^/]+(?:\/thumbnail)?$/

/** A door that does not exist: no request goes out over the network. */
const DOOR = 'http://villapps.invalid'

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

function responseOf({ status, headers, body, binary }: EmbedResponse): Response {
  return new Response(NO_BODY.has(status) ? null : binary ? bytesOf(body) : body, { status, headers })
}

const headersOf = (init: RequestInit | undefined): Record<string, string> => {
  const given = init?.headers
  const entries = given instanceof Headers ? [...given.entries()] : Array.isArray(given) ? given : Object.entries(given ?? {})
  return Object.fromEntries(entries.filter(([name]) => !HOST_HEADERS.has(name!.toLowerCase())) as Array<[string, string]>)
}

/** The error, in the contract's shape, of sending bytes: only text goes through the bridge. */
const noUploads = (message: string): Response => json(501, { error: { code: 'bad_request', message, details: [{ rule: 'embed_no_uploads', message }] } })

/**
 * The hosted page's `fetch`: `GET /v1` and `GET /v1/apps` are answered here with what it was given; everything else goes out through
 * `host.send`. A rejected `send` means no connection (`TypeError`, like the browser's `fetch`).
 */
export function embedFetch(host: Pick<EmbedHost, 'app' | 'engine' | 'send'>, uploadsMessage: string): typeof fetch {
  return async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const method = (init?.method ?? 'GET').toUpperCase()
    const signal = init?.signal ?? undefined
    const aborted = () => new DOMException('aborted', 'AbortError')
    if (signal?.aborted) throw aborted()
    if (method === 'GET' && url.pathname === '/v1') return json(200, embedEngine(host.engine))
    if (method === 'GET' && url.pathname === '/v1/apps') return json(200, { apps: [host.app] })
    const body = init?.body ?? null
    if (body !== null && typeof body !== 'string') return noUploads(uploadsMessage)
    const request: EmbedRequest = { method, path: `${url.pathname}${url.search}`, headers: headersOf(init), body, binary: method === 'GET' && BYTES.test(url.pathname) }
    return new Promise<Response>((resolve, reject) => {
      const abort = () => reject(aborted())
      signal?.addEventListener('abort', abort, { once: true })
      const answer = async () => responseOf(await host.send(request))
      answer()
        .then(resolve, (error) => reject(new TypeError(`Failed to fetch: ${error instanceof Error ? error.message : String(error)}`)))
        .finally(() => signal?.removeEventListener('abort', abort))
    })
  }
}

/** The engine client of the hosted page. The session belongs to whoever hosts it: there is none here. */
export function embedClient(host: Pick<EmbedHost, 'app' | 'engine' | 'send'>, language: string, uploadsMessage: string): EngineClient {
  return new EngineClient({
    door: DOOR,
    token: '',
    language,
    fetch: embedFetch(host, uploadsMessage),
    // A file in an upload goes through `XMLHttpRequest`, which has no network here.
    upload: async () => noUploads(uploadsMessage),
  })
}
