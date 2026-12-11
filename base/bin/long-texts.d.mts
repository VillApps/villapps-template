import type { LongTextFinding, TextEntry } from './messages.mjs'

export function collectTextEntries(appDir: string, appLanguage?: string): TextEntry[]
export function describeLongText(finding: LongTextFinding, language?: string): string
export function buttonMessageKeys(appDir: string): Set<string>
