export const MAX_FILES: number
export const MAX_BYTES: number
export class PhotoError extends Error {}
export interface PhotoResult {
  folder: string
  system: string
  version: string
  files: number
  page: string
}
export function parseArgs(argv: string[]): { version: string | null; out: string | null }
export function pageFingerprint(entries: { rel: string; size: number; bytes: Uint8Array }[]): string
export function npmBuild(root: string): void
export function makePhoto(options?: { root?: string; version?: string; out?: string | null; build?: (root: string) => void }): PhotoResult
export function main(argv?: string[], root?: string, options?: { build?: (root: string) => void }): number
