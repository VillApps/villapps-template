import type { ErrorCode, MapBackground } from '../sdk'
import type { RecordedRequest } from './fake-engine'

type Json = Record<string, unknown>
type Failure = { status: number; code: ErrorCode; message: string }

const PROVIDERS = {
  openfreemap: { name: 'OpenFreeMap', host: 'tiles.openfreemap.org', style_url: 'https://tiles.openfreemap.org/styles/liberty' },
  maptiler: { name: 'MapTiler', host: 'api.maptiler.com', style_url: 'https://api.maptiler.com/maps/streets-v4/style.json?key=fake' },
} as const

/** The map background (contract v1, `map.yaml`) of the fake engine; the owner's settings are changed by the test. */
export class FakeMap {
  provider: keyof typeof PROVIDERS = 'openfreemap'
  /** The owner turned the background off. */
  off = false
  /** The servers that this person accepted. */
  accepted = new Set<string>()
  /** While they have a value, reading the background and accepting it answer that error. */
  failure: Failure | null = null
  acceptFailure: Failure | null = null

  constructor(
    private readonly error: (status: number, code: ErrorCode, message: string, details?: Json[]) => Response,
    private readonly json: (status: number, body: unknown) => Response,
  ) {}

  background(): MapBackground {
    const { name, host, style_url } = PROVIDERS[this.provider]
    return { provider: this.provider, name, host, style_url: this.off ? null : style_url, off: this.off, accepted: this.accepted.has(host) }
  }

  route(request: RecordedRequest, rest: string): Response | null {
    if (request.method === 'GET' && rest === 'map') return this.failure ? this.error(this.failure.status, this.failure.code, this.failure.message) : this.json(200, this.background())
    if (request.method !== 'POST' || rest !== 'map/accept') return null
    if (this.acceptFailure) return this.error(this.acceptFailure.status, this.acceptFailure.code, this.acceptFailure.message)
    const host = (request.body as { host?: unknown } | undefined)?.host
    if (typeof host !== 'string' || host === '') return this.error(400, 'bad_request', 'host is needed.', [{ rule: 'required', message: 'host is needed.' }])
    const message = 'The provider of the map changed.'
    if (host !== PROVIDERS[this.provider].host) return this.error(409, 'conflict', message, [{ rule: 'map_provider_changed', message }])
    this.accepted.add(host)
    return this.json(200, this.background())
  }
}
