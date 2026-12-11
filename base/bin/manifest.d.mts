export const MANIFEST_PATH: string
export interface BaseManifest {
  version: string
  algorithm: 'sha256'
  files: Record<string, string>
}
export function baseFiles(root?: string): string[]
export function sha256Of(bytes: Uint8Array): string
export function computeManifest(root?: string): BaseManifest
export function serialize(manifest: BaseManifest): string
export function writeManifest(root?: string): number
export function diffManifest(root?: string): { missing: boolean; modified: string[]; absent: string[]; extra: string[]; versionChanged: boolean; upToDate: boolean }
export function main(argv?: string[], root?: string): number
