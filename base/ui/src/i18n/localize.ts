import type { LocalizedText } from '../../../sdk'

/**
 * Picks the text from a string or from a per-language map: the requested language, then the app's, then the first
 * available (so an untranslated text is never shown empty).
 */
export function localize(text: LocalizedText | undefined | null, language: string, appLanguage: string): string {
  if (text === undefined || text === null) return ''
  if (typeof text === 'string') return text
  const short = (tag: string) => tag.split('-')[0]!.toLowerCase()
  const keys = Object.keys(text)
  const by = (tag: string) => keys.find((k) => k === tag) ?? keys.find((k) => short(k) === short(tag))
  const key = by(language) ?? by(appLanguage) ?? keys[0]
  return key ? (text[key] ?? '') : ''
}

/** The first language in `candidates` that `available` offers (compares by primary part: `es-MX` → `es`). */
export function pickLanguage(candidates: Array<string | undefined>, available: string[], fallback: string): string {
  for (const candidate of candidates) {
    if (!candidate) continue
    const short = candidate.split('-')[0]!.toLowerCase()
    const hit = available.find((a) => a.toLowerCase() === candidate.toLowerCase()) ?? available.find((a) => a.split('-')[0]!.toLowerCase() === short)
    if (hit) return hit
  }
  return fallback
}

/** The base's languages that are written right to left. */
const RTL = new Set(['ar', 'fa', 'he', 'ur'])

export const directionOf = (language: string): 'rtl' | 'ltr' => (RTL.has(language.toLowerCase().split('-')[0]!) ? 'rtl' : 'ltr')
