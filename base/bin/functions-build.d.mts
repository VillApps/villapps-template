type Env = Record<string, string | undefined>

export const MAIN_LIMIT: number
export function mainLimit(appDir: string): number
export const GENERATED_MARK: string
export const PREAMBLE: string
export const INTERPRETER_GAPS: readonly string[]

/** Why an action could not be joined. Every kind carries the action's `name`. */
export type BuildProblem =
  /** It imports a module of Node (`fs`, `node:net`…): `library` is the installed library that asks for it, or `null` if the action's own code does. */
  | { kind: 'node_module'; name: string; library: string | null; wants: string; file: string | null; line: number | null }
  /** It imports a file that does not exist (`package` null), a library that is not installed, or one installed with no version for this platform (`installed`). */
  | { kind: 'unresolved'; name: string; wants: string; package: string | null; installed: boolean; file: string | null; line: number | null }
  /** Even minified it is larger than `limit` (`mainLimit`). */
  | { kind: 'too_large'; name: string; size: number; limit: number }
  /** `index.js` has no `export default`. */
  | { kind: 'no_default'; name: string }
  /** There is an `index.js` and a `main.js` written by hand (without `GENERATED_MARK`): it is not overwritten. */
  | { kind: 'handwritten'; name: string }
  /** Any other error of esbuild (syntax…), with its text. */
  | { kind: 'error'; name: string; message: string; file: string | null; line: number | null }

export interface GeneratedFunction {
  name: string
  dir: string
  source: string
  target: string
}

export type BundleResult = { ok: true; code: string; size: number; minified: boolean } | { ok: false; problem: BuildProblem }

export interface SyncReport {
  rebuilt: string[]
  upToDate: string[]
  failed: BuildProblem[]
  gaps: { name: string; globals: string[] }[]
}

export function isGenerated(text: string): boolean
export function findGenerated(appDir: string): GeneratedFunction[]
export function bundleFunction(root: string, appDir: string, name: string): Promise<BundleResult>
export function syncFunctions(root: string, appDir: string, options?: { write?: boolean; names?: string[] }): Promise<SyncReport>
export function interpreterGaps(code: string): string[]
export function reportLines(report: SyncReport, env?: Env): string[]
export function main(env?: Env, root?: string): Promise<number>
