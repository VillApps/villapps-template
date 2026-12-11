// The languages written right to left, by their primary subtag, and the scripts with which another
// language would also do so (`az-Arab`).
const RTL_LANGUAGES = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'iw', 'ks', 'nqo', 'ps', 'sd', 'syr', 'ug', 'ur', 'yi'])
const RTL_SCRIPTS = new Set(['arab', 'hebr', 'nkoo', 'syrc', 'thaa'])

/** The direction a language is written in (`ar-EG` → `rtl`); a stated script takes precedence over the language. */
export function directionOf(language: string): 'ltr' | 'rtl' {
  const parts = language.toLowerCase().split('-')
  const script = parts.slice(1).find((part) => /^[a-z]{4}$/.test(part))
  if (script) return RTL_SCRIPTS.has(script) ? 'rtl' : 'ltr'
  return RTL_LANGUAGES.has(parts[0]!) ? 'rtl' : 'ltr'
}
