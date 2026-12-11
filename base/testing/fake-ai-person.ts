import type { AiCall, Production, Proposal, UndoRequest, WindowCommandAnswer, WindowShow } from '../sdk'
import type { RecordedRequest } from './fake-engine'

type Reply = { status: number; body: unknown } | Response

const refuse = (status: number, code: string, rule: string, message: string): Reply => ({ status, body: { error: { code, message, details: [{ rule, message }] } } })

/** An open window: the page that holds the order stream. */
interface FakeWindow {
  id: string
  controller: ReadableStreamDefaultController<Uint8Array>
}

/**
 * The part of the fake engine for "the AI with the person", undo and production: the AI's calls, what it asked to
 * undo, its proposals, the window's order stream (with `show` and `see` as the AI would send them) and the app's
 * mode. It is announced with `FakeEngine.capabilities`.
 */
export class FakeAiPerson {
  /** The AI's calls, newest first (with all their writes; the list cuts them at 10). */
  calls: AiCall[] = []
  undoRequests: UndoRequest[] = []
  proposals: Proposal[] = []
  production: Production = {
    app: 'my_app', name: 'My app', mode: 'works', since: null, by: null, photo: null, differs: [], differs_total: 0,
    can_close: { ok: true, problems: [] }, request: null, asked_by_ai: null,
  }
  /** How many order streams were opened and the id each one received. */
  windows: string[] = []
  /** Every answer that arrived, late ones too. */
  answers: Array<{ command: string; answer: WindowCommandAnswer }> = []
  /** The proposals that were saved (`VillApps-Proposal` header) and the ones that were discarded. */
  saved: string[] = []
  discarded: string[] = []
  /** Through the network door the stream and the proposals do not exist. */
  ownerOnly = false
  private open: FakeWindow | null = null
  private waiting = new Map<string, (answer: WindowCommandAnswer) => void>()
  private count = 0
  private encoder = new TextEncoder()

  private uuid(): string {
    this.count += 1
    return `00000000-0000-4000-8000-${String(this.count).padStart(12, '0')}`
  }

  private send(event: string, data: unknown): void {
    this.open?.controller.enqueue(this.encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
  }

  /** Is there a window with its stream open? */
  get connected(): boolean {
    return this.open !== null
  }

  private command(event: 'show' | 'see', data: Record<string, unknown>): Promise<WindowCommandAnswer> {
    if (!this.open) return Promise.reject(new Error('no_window'))
    const command = this.uuid()
    return new Promise((resolve) => {
      this.waiting.set(command, resolve)
      this.send(event, { command, ...data })
    })
  }

  /** The AI takes the person to a place; resolves with what the page answered. */
  show(target: WindowShow['target']): Promise<WindowCommandAnswer> {
    return this.command('show', { target })
  }

  /** The AI asks what the person has on screen. */
  see(): Promise<WindowCommandAnswer> {
    return this.command('see', {})
  }

  /** The engine stops waiting for the open orders (they timed out). */
  forget(): void {
    this.waiting.clear()
  }

  /** The AI proposes a record: it stays in the list and the window knows about it. */
  propose(partial: Partial<Proposal> & Pick<Proposal, 'screen' | 'values'>): Proposal {
    const proposal: Proposal = {
      id: this.uuid(), record: null, client: { name: 'my-ai', registered: true }, created_at: '2026-11-22T10:00:00.000000Z',
      shown_values: partial.values as Proposal['shown_values'], before: null, changed: [], same: [], ...partial,
    }
    this.proposals.push(proposal)
    this.send('proposals', { pending: this.proposals.length })
    return proposal
  }

  /** The AI withdraws it, or leaves because the session ended. */
  withdraw(id: string): void {
    this.proposals = this.proposals.filter((p) => p.id !== id)
    this.send('proposals', { pending: this.proposals.length })
  }

  heartbeat(): void {
    this.send('heartbeat', { heartbeat: true })
  }

  /** The engine closes the stream in an orderly way (another window, or it restarts). */
  drop(): void {
    const open = this.open
    this.open = null
    try {
      open?.controller.close()
    } catch {
      // already closed
    }
  }

  /** The connection is cut halfway. */
  cut(): void {
    const open = this.open
    this.open = null
    open?.controller.error(new TypeError('network error'))
  }

  /** On saving with `VillApps-Proposal`: the rejection if it is no longer there, or `null`. */
  refuseProposal(request: RecordedRequest): Reply | null {
    const id = request.headers.get('VillApps-Proposal')
    if (!id || this.proposals.some((p) => p.id === id)) return null
    return refuse(409, 'conflict', 'proposal_gone', 'The proposal is gone.')
  }

  /** The record was saved: the proposal ends. */
  settleProposal(request: RecordedRequest): void {
    const id = request.headers.get('VillApps-Proposal')
    if (!id) return
    this.saved.push(id)
    this.withdraw(id)
  }

  route(request: RecordedRequest, rest: string, signal?: AbortSignal): Reply | null {
    const { method } = request
    if (method === 'GET' && rest === 'ai-calls') {
      const screen = request.query.get('screen')
      const limit = Number(request.query.get('limit') ?? 20)
      const start = Number(request.query.get('cursor') ?? 0)
      const all = this.calls.filter((c) => !screen || c.entries.some((e) => e.screen === screen))
      const calls = all.slice(start, start + limit).map((c) => ({ ...c, entries: c.entries.slice(0, 10), entries_more: Math.max(0, c.entries.length - 10) }))
      return { status: 200, body: { calls, next_cursor: start + limit < all.length ? String(start + limit) : null } }
    }
    const call = /^ai-calls\/([^/]+)$/.exec(rest)
    if (method === 'GET' && call) {
      const found = this.calls.find((c) => c.call === call[1])
      return found ? { status: 200, body: found } : refuse(404, 'not_found', 'call_unknown', 'No such call.')
    }
    if (method === 'GET' && rest === 'undo-requests') return { status: 200, body: { requests: this.undoRequests } }
    // Planning, undoing, confirming and changing mode are up to the person, in the engine's screens.
    if (rest.startsWith('ai-calls/') || rest.startsWith('undo-requests/') || (rest.startsWith('production') && method !== 'GET')) {
      return refuse(403, 'audience_denied', 'audience_denied', 'Only the engine screens may do this.')
    }
    if (method === 'GET' && rest === 'production') return { status: 200, body: this.production }
    if (rest === 'proposals' || rest.startsWith('proposals/') || rest.startsWith('window/')) {
      if (this.ownerOnly) return refuse(403, 'audience_denied', 'owner_only', 'Only the window of this machine.')
    }
    if (method === 'GET' && rest === 'proposals') {
      const summary = ({ id, screen, record, client, created_at }: Proposal) => ({ id, screen, record, client, created_at })
      return { status: 200, body: { proposals: this.proposals.map(summary) } }
    }
    const proposal = /^proposals\/([^/]+)$/.exec(rest)
    if (proposal) {
      const found = this.proposals.find((p) => p.id === proposal[1])
      if (!found) return refuse(404, 'not_found', 'proposal_unknown', 'No such proposal.')
      if (method === 'GET') return { status: 200, body: { proposal: found } }
      if (method === 'DELETE') {
        this.discarded.push(found.id)
        this.withdraw(found.id)
        return { status: 200, body: { discarded: found.id } }
      }
    }
    if (method === 'GET' && rest === 'window/commands') return this.stream(signal)
    const answer = /^window\/commands\/([^/]+)\/answer$/.exec(rest)
    if (method === 'POST' && answer) {
      const body = request.body as WindowCommandAnswer
      this.answers.push({ command: answer[1]!, answer: body })
      const resolve = this.waiting.get(answer[1]!)
      if (!resolve || body.window !== this.windows.at(-1)) return refuse(404, 'not_found', 'command_unknown', 'No such command.')
      this.waiting.delete(answer[1]!)
      resolve(body)
      return { status: 200, body: { received: true } }
    }
    return null
  }

  private stream(signal?: AbortSignal): Response {
    // A new stream of the same app replaces the previous one, which ends.
    this.drop()
    const id = this.uuid()
    this.windows.push(id)
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const mine = { id, controller }
        this.open = mine
        this.send('window', { window: id })
        signal?.addEventListener('abort', () => {
          if (this.open === mine) this.open = null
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
}
