export interface MessageProblemInfo {
  code: 'invalid_json' | 'not_object' | 'not_flat_map' | 'not_text'
  detail: string
}
export function parseMessageFile(
  text: string,
  shape: 'flat' | 'by-language',
): { messages: Record<string, unknown>; problem?: undefined } | { problem: MessageProblemInfo; messages?: undefined }
export function describeMessageProblem(problem: MessageProblemInfo, language?: string): string
export interface TextEntry {
  file: string
  key: string
  language: string
  text: string
  kind: 'label' | 'sentence'
}
export interface LongTextFinding {
  file: string
  key: string
  language: string
  words: number
  limit: number
  kind: 'label' | 'sentence'
}
export const LONG_TEXT_LIMITS: { label: number; sentence: number }
export function wordCount(text: string, language: string): number
export function longTextFindings(entries: TextEntry[]): LongTextFinding[]
