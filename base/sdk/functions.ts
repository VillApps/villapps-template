import type { EngineClient } from './client'
import { EngineError, retryTransient } from './errors'
import type { components } from './schema'

type S = components['schemas']

/** A run of an action with code (`FunctionRun` of the contract): its state, progress, log, result or named error. */
export type FunctionRun<R = unknown> = Omit<S['FunctionRun'], 'result'> & { result: R }
export type FunctionRunSummary = S['FunctionRunSummary']
export type FunctionRunState = S['FunctionRunState']
/** Why a run was interrupted: its time limit, someone cancelled it, the engine restarted or there was no isolation. */
export type FunctionRunInterruption = S['FunctionRunInterruption']
export type FunctionSelection = NonNullable<S['FunctionRunRequest']['selection']>
export interface FunctionRunOptions {
  /** The input, with the shape of the `input` that the action declares. */
  input?: unknown
  /** The records the person chose in the list with the action's button. */
  selection?: FunctionSelection
}

/** How many records a button chooses: none, one or several. */
export type FunctionButtonSelection = 'none' | 'one' | 'many'
/** An action that the caller can run (`listAvailableFunctions`): only the approved and granted ones, with their texts in their language (they are data, not instructions). */
export type AvailableFunction = S['AvailableFunction']
/** A button in a screen's list that runs an action. */
export type FunctionButton = AvailableFunction['buttons'][number]

/** How often, in ms, `runFunctionAndWait` reads the run again. */
export const FUNCTION_POLL_MS = 250

/** How a run ended badly: `failed` (the code threw a named error) or `interrupted` (with its reason). */
export class FunctionRunError extends Error {
  /** The name of what the code threw (`TypeError`, that of a custom error) or `RunnerError`; `null` if it was an interruption. */
  readonly errorName: string | null
  readonly state: 'failed' | 'interrupted'
  /** The reason for an interruption (`deadline`, `cancelled`, `restart`, `no_sandbox`); `null` if it failed. */
  readonly reason: FunctionRunInterruption | null
  readonly run: FunctionRun

  constructor(run: FunctionRun) {
    const failed = run.state === 'failed'
    super(failed ? (run.error?.message ?? 'The action failed.') : `The action was interrupted (${run.reason ?? 'unknown'}).`)
    this.name = 'FunctionRunError'
    this.state = failed ? 'failed' : 'interrupted'
    this.errorName = failed ? (run.error?.name ?? 'RunnerError') : null
    this.reason = failed ? null : (run.reason ?? null)
    this.run = run
  }
}

export interface RunAndWaitOptions extends FunctionRunOptions {
  /** Called with each new progress update (`ctx.progress`) and with the run that brought it. */
  onProgress?: (progress: unknown, run: FunctionRun) => void
  /**
   * On abort the run is cancelled in the engine (also if the POST that launches it had not yet been answered) and the promise is
   * rejected with `AbortError`; if the engine could not cancel it, with its `EngineError`, and if it had already finished, as it finished.
   */
  signal?: AbortSignal
  /**
   * The first wait between reads, in ms (250 by default; tests lower it). The wait then grows little by little, up to
   * 2000 ms or 8 times `pollMs` if that is less (or `pollMs` itself if it is more than 2000).
   */
  pollMs?: number
}

export interface FunctionApi {
  /** The actions that the caller can run, with their buttons. */
  available(): Promise<AvailableFunction[]>
  run(id: string, options?: FunctionRunOptions): Promise<FunctionRun>
  get(id: string, run: number): Promise<FunctionRun>
  cancel(id: string, run: number): Promise<FunctionRun>
  list(id: string): Promise<FunctionRunSummary[]>
  /**
   * Runs the action and waits for its result (reads the run first after 250 ms and then more spaced, up to every 2 s); if
   * it fails or is interrupted, throws `FunctionRunError`.
   */
  runAndWait<R = unknown>(id: string, options?: RunAndWaitOptions): Promise<R>
}

const abortError = () => new DOMException('aborted', 'AbortError')

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })

/**
 * Runs an action with code (atom `function`, `app/functions/<name>/`) and waits for its result: launches the run,
 * reads it after `pollMs` (250) and then more spaced (up to 2000 ms, see `pollMs`) until it finishes and returns its `result`; `onProgress` receives each progress update. If the code
 * threw an error or the run was interrupted, throws `FunctionRunError` (with the error's name or the reason); if the
 * engine rejects the run (no permission, not approved, input that does not fit), throws its `EngineError`.
 */
export async function runFunctionAndWait<R = unknown>(client: EngineClient, app: string, id: string, options: RunAndWaitOptions = {}): Promise<R> {
  const { signal, onProgress, pollMs = FUNCTION_POLL_MS, ...request } = options
  if (signal?.aborted) throw abortError()
  let run = await client.runFunction(app, id, request)
  let last: unknown = null
  // The wait between reads grows gradually (up to 2 s, or 8 times `pollMs` if that is less): a long action does not issue
  // hundreds of reads with their log entry, and whoever asks for a high `pollMs` does not end up reading every 8 times that.
  const longest = Math.max(pollMs, Math.min(pollMs * 8, 2000))
  let interval = pollMs
  for (;;) {
    if (run.progress !== null && run.progress !== undefined && JSON.stringify(run.progress) !== JSON.stringify(last)) {
      last = run.progress
      onProgress?.(run.progress, run as FunctionRun)
    }
    if (run.state === 'done') return (run as FunctionRun<R>).result
    if (run.state === 'failed' || run.state === 'interrupted') throw new FunctionRunError(run as FunctionRun)
    // It is checked here and not in an `abort` listener: that way it is also cancelled if they aborted before the run's POST
    // was answered. What the engine says rules: if it could not cancel, its error is thrown; if the run had already
    // finished, it is delivered as it finished.
    if (signal?.aborted) {
      run = await client.cancelFunctionRun(app, id, run.id)
      if (run.state === 'done') return (run as FunctionRun<R>).result
      if (run.state === 'failed' || (run.state === 'interrupted' && run.reason !== 'cancelled')) throw new FunctionRunError(run as FunctionRun)
      throw abortError()
    }
    try {
      await wait(interval, signal)
      interval = Math.min(longest, Math.ceil(interval * 1.5))
    } catch {
      // `wait` is only rejected on abort: the next iteration cancels.
      continue
    }
    try {
      // A transient cut (no response or 5xx) does not mark the action as failed: it keeps running in the engine and could be launched twice.
      run = await retryTransient(() => client.getFunctionRun(app, id, run.id), (ms) => wait(ms, signal), pollMs * 2)
    } catch (error) {
      // If they aborted during the retry wait, the next round cancels.
      if (signal?.aborted && (error as { name?: string } | null)?.name === 'AbortError') continue
      throw error
    }
  }
}

/** The code-action operations bound to an app. */
export function functions(client: EngineClient, app: string): FunctionApi {
  return {
    available: () => client.listAvailableFunctions(app),
    run: (id, options) => client.runFunction(app, id, options),
    get: (id, run) => client.getFunctionRun(app, id, run),
    cancel: (id, run) => client.cancelFunctionRun(app, id, run),
    list: (id) => client.listFunctionRuns(app, id),
    runAndWait: (id, options) => runFunctionAndWait(client, app, id, options),
  }
}

/** The name of the error with which an action failed (what its code threw), or `null` if the error is not about that. */
export function functionErrorName(error: unknown): string | null {
  return error instanceof FunctionRunError ? error.errorName : null
}

/** The rule with which the engine rejected starting the run (`function_not_approved`, `function_input_invalid`, `denied`…), or `null`. */
export function functionRule(error: unknown): string | null {
  if (!(error instanceof EngineError)) return null
  return error.details.find((d) => typeof d.rule === 'string')?.rule ?? null
}
