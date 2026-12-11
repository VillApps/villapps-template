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
