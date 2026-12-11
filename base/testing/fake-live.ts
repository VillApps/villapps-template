import type { LiveRequest } from '../sdk'
import type { RecordedRequest } from './fake-engine'

type Reply = { status: number; body: unknown }

const refuse = (status: number, rule: string): Reply => ({
  status,
  body: { error: { code: status === 404 ? 'not_found' : 'conflict', message: `Refused by ${rule}.`, details: [{ rule, message: `Refused by ${rule}.` }] } },
})

/**
 * The live capture of the fake engine (`live.yaml`): what the AI asked of whoever uses the page, who took it and
 * how it ended. It is announced with `FakeEngine.capabilities` (`live-capture`).
 */
export class FakeLive {
  requests: LiveRequest[] = []
  /** Who has taken each one. */
  takenBy = new Map<string, string>()
  /** Each time the list was asked for, with which `holder`. */
  polls: string[] = []
  pollMs = 4_000
  /** Every thing done with a request, in order (`take`, `release`, `decline`, `expire:<reason>`, `done`). */
  log: Array<[action: string, id: string]> = []
  /** While it has a value, asking for the list answers that error. */
  listFailure: { status: number; code: string } | null = null
  /** The next save with a header is rejected with this rule, as if the request had changed just before. */
  refuseSave: string | null = null
  private count = 0

  /** The AI asks for a capture. */
  ask(partial: Pick<LiveRequest, 'screen' | 'field' | 'kind'> & Partial<LiveRequest>): LiveRequest {
    this.count += 1
    const request: LiveRequest = {
      id: `00000000-0000-4000-8000-${String(this.count).padStart(12, '0')}`,
      state: 'pending', reason: null, record: null, to: 'owner', client: 'my-ai',
      created_at: '2026-11-30T18:00:00Z', expires_at: '2026-11-30T18:10:00Z',
      taken_by_me: false, resolved_at: null, result_record: null, notice: null, phone_open: null, ...partial,
    }
    this.requests.push(request)
    return request
  }

  get(id: string): LiveRequest {
    return this.requests.find((r) => r.id === id)!
  }

  /** Ends outside the page (it was denied on their phone, it expired…). */
  end(id: string, state: 'declined' | 'expired' | 'done'): void {
    this.get(id).state = state
    this.takenBy.delete(id)
  }

  /** Another device of the person takes it. */
  takeElsewhere(id: string): void {
    this.get(id).state = 'taken'
    this.takenBy.set(id, 'another')
  }

  /** What was taken expires: it goes back to waiting. */
  lapse(id: string): void {
    this.get(id).state = 'pending'
    this.takenBy.delete(id)
  }

  private seen(request: LiveRequest, holder: string): LiveRequest {
    return { ...request, taken_by_me: request.state === 'taken' && this.takenBy.get(request.id) === holder }
  }

  route(request: RecordedRequest, rest: string): Reply | null {
    if (request.method === 'GET' && rest === 'live-requests') {
      const holder = request.query.get('holder') ?? ''
      this.polls.push(holder)
      if (this.listFailure) return { status: this.listFailure.status, body: { error: { code: this.listFailure.code, message: 'No list.' } } }
      const screen = request.query.get('screen')
      const seen = this.requests.filter((r) => !screen || r.screen === screen).map((r) => this.seen(r, holder))
      return { status: 200, body: { requests: [...seen.filter((r) => r.taken_by_me), ...seen.filter((r) => r.state === 'pending')], poll_ms: this.pollMs } }
    }
    const action = /^live-requests\/([^/]+)\/(take|release|decline|expire)$/.exec(rest)
    if (request.method !== 'POST' || !action) return null
    const [, id, what] = action as unknown as [string, string, 'take' | 'release' | 'decline' | 'expire']
    const { holder, reason } = request.body as { holder: string; reason?: LiveRequest['reason'] }
    const found = this.requests.find((r) => r.id === id)
    if (!found) return refuse(404, 'live_request_not_found')
    if (found.state !== 'pending' && found.state !== 'taken') return refuse(409, 'live_request_final')
    const owner = this.takenBy.get(id)
    if (found.state === 'taken' && owner !== holder) return refuse(409, what === 'take' ? 'live_request_taken' : 'live_request_not_yours')
    if (what === 'expire' && owner !== holder) return refuse(409, 'live_request_not_yours')
    this.log.push([what === 'expire' ? `expire:${reason}` : what, id])
    if (what === 'take') {
      found.state = 'taken'
      this.takenBy.set(id, holder)
    } else {
      this.takenBy.delete(id)
      found.state = what === 'release' ? 'pending' : what === 'decline' ? 'declined' : 'expired'
      if (what === 'expire') found.reason = reason!
    }
    return { status: 200, body: this.seen(found, holder) }
  }

  private header(request: RecordedRequest): { id: string; holder: string } | null {
    const m = /^([0-9a-f-]{36});holder=([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.exec(request.headers.get('VillApps-Live-Request') ?? '')
    return m ? { id: m[1]!, holder: m[2]! } : null
  }

  /** On saving with `VillApps-Live-Request`: the rejection (nothing is written), or `null`. */
  refuseLive(request: RecordedRequest, screen: string, record: number | null): Reply | null {
    const hold = this.header(request)
    if (!hold) return request.headers.has('VillApps-Live-Request') ? { status: 400, body: { error: { code: 'bad_request', message: 'Bad header.', details: [{ rule: 'invalid_header', message: 'Bad header.' }] } } } : null
    if (this.refuseSave) {
      const rule = this.refuseSave
      this.refuseSave = null
      return refuse(409, rule)
    }
    const found = this.requests.find((r) => r.id === hold.id)
    if (!found) return refuse(409, 'live_request_not_found')
    if (found.state === 'taken' && this.takenBy.get(found.id) !== hold.holder) return refuse(409, 'live_request_not_yours')
    if (found.state !== 'taken' && found.state !== 'pending') return refuse(409, 'live_request_final')
    if (found.screen !== screen || found.record !== record) return refuse(409, 'live_request_mismatch')
    const value = (request.body as { values: Record<string, unknown> }).values[found.field]
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) return refuse(409, 'live_field_missing')
    return null
  }

  /** The record was saved: the request is attended. */
  settleLive(request: RecordedRequest, record: number): void {
    const hold = this.header(request)
    if (!hold) return
    const found = this.get(hold.id)
    found.state = 'done'
    found.result_record = record
    this.takenBy.delete(found.id)
    this.log.push(['done', found.id])
  }
}
