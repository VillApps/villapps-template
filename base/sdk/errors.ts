import type { ErrorCode, ErrorDetail } from './types'

/** Client-side codes that the contract does not define (there was no response from the engine). */
export type ClientErrorCode = 'unreachable' | 'unexpected_response'

/**
 * An engine error with the contract's single shape: code, message in the requested language and, for each problem,
 * file, atom, field and rule (`details`). `status` is 0 if the engine did not answer.
 */
export class EngineError extends Error {
  readonly status: number
  readonly code: ErrorCode | ClientErrorCode
  readonly details: ErrorDetail[]

  constructor(status: number, code: ErrorCode | ClientErrorCode, message: string, details: ErrorDetail[] = []) {
    super(message)
    this.name = 'EngineError'
    this.status = status
    this.code = code
    this.details = details
  }

  /** The problems of a record field, by field name. */
  detailsByField(): Map<string, ErrorDetail[]> {
    const map = new Map<string, ErrorDetail[]>()
    for (const detail of this.details) {
      if (!detail.field) continue
      const list = map.get(detail.field) ?? []
      list.push(detail)
      map.set(detail.field, list)
    }
    return map
  }
}

/** Reads the body of a contract error; if it does not have that shape, reports it as an unexpected response. */
export async function errorFromResponse(response: Response): Promise<EngineError> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  const error = (body as { error?: { code?: ErrorCode; message?: string; details?: ErrorDetail[] } } | null)?.error
  if (error && typeof error.code === 'string' && typeof error.message === 'string') {
    return new EngineError(response.status, error.code, error.message, Array.isArray(error.details) ? error.details : [])
  }
  return new EngineError(response.status, 'unexpected_response', `El motor contestó ${response.status} sin el cuerpo de error del contrato.`)
}

/** Did the engine reject with this rule? (`ErrorDetail.rule`, e.g. `proposal_gone`.) */
export function hasRule(error: unknown, rule: string): error is EngineError {
  return error instanceof EngineError && error.details.some((detail) => detail.rule === rule)
}

/** A failure that can pass by itself: the engine did not answer (status 0) or failed inside (5xx). */
export function isTransient(error: unknown): boolean {
  return error instanceof EngineError && (error.status === 0 || error.status >= 500)
}

// The rules with which the engine says that the other end did not answer, or that there was no free connection in time.
const PASSING_RULES: ReadonlySet<string> = new Set(['host_unreachable', 'host_request_failed', 'service_unreachable', 'group_connections_busy'])

/**
 * Is it worth asking again for as long as it takes? Nobody answered, something in between did (502 and up) or the engine
 * says that the other end is missing. A 500 of the engine itself is not: it would answer the same.
 */
export function willPass(error: unknown): boolean {
  return error instanceof EngineError && (error.status === 0 || error.status > 500 || error.details.some((detail) => PASSING_RULES.has(detail.rule ?? '')))
}

/**
  * Performs a read and, if it fails transiently, repeats it up to `retries` times, waiting `baseMs`, double, quadruple…
  * (`pause` is the wait, which can be rejected on abort). Any other error, or running out of attempts, is rethrown as is.
 */
export async function retryTransient<T>(read: () => Promise<T>, pause: (ms: number) => Promise<void>, baseMs: number, retries = 4): Promise<T> {
  for (let n = 0; ; n += 1) {
    try {
      return await read()
    } catch (error) {
      if (n >= retries || !isTransient(error)) throw error
      await pause(baseMs * 2 ** n)
    }
  }
}
