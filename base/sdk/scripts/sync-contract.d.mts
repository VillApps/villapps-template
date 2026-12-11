export const APP_SCHEMAS: string[]
export const NEVER_COPIED: string[]
export const OUT_FOLDERS: string[]
export function nameHash(name: string): string
export function filesUnder(dir: string): string[]
export function trackedFiles(dir: string): string[] | null
export function contractFiles(contractDir: string): string[]
export function untrackedFiles(contractDir: string): string[]
export function destinationOf(file: string, never?: string[]): string | null
export function plan(contractDir: string, never?: string[]): { from: string; to: string }[]
export function copyFiles(root?: string): string[]
export function differences(contractDir: string, root?: string, never?: string[]): string[]
export function sync(contractDir: string, root?: string, never?: string[]): { written: string[]; removed: string[] }
