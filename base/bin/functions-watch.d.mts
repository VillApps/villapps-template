import type { Plugin } from 'vite'
import type { SyncReport } from './functions-build.mjs'

export function isRelevant(path: string, paths: { root: string; appDir: string }): boolean
export function functionsWatcher(options: {
  root: string
  appDir: string
  sync?: (root: string, appDir: string) => Promise<SyncReport>
  log?: (line: string) => void
  delayMs?: number
}): Plugin
