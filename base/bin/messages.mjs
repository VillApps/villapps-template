// The app's text files (`app/messages/<language>.json` and `app/field-types/<type>/messages.json`): what shape they
// must have and how they are checked. The page uses it (to skip a bad file and say so, without taking down the rest) and
// `npm run check` (to say which file is wrong); that is why it is plain JavaScript, with nothing from Node or the browser.

/** A flat map of texts: `{ "key": "text" }`. Returns the problem or `null`. */
function flatProblem(value, prefix = '') {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { code: 'not_flat_map', detail: prefix }
  for (const [key, text] of Object.entries(value)) {
    if (typeof text !== 'string') return { code: 'not_text', detail: `${prefix}${key}` }
  }
  return null
}

/**
 * Reads a text file. `shape` is `flat` (`app/messages/<language>.json`: a flat map of texts) or `by-language`
 * (the `messages.json` of a field type: a map of texts per language). Returns `{ messages }` or `{ problem }`, where
 * `problem` is `{ code, detail }`: `invalid_json` (detail: what the reader said), `not_object` (it is not a map),
 * `not_flat_map` or `not_text` (detail: the key, with its language if there is one, that is not a text).
 */
export function parseMessageFile(text, shape) {
  let value
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { problem: { code: 'invalid_json', detail: error instanceof Error ? error.message : String(error) } }
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { problem: { code: 'not_object', detail: '' } }
  if (shape === 'flat') {
    const problem = flatProblem(value)
    return problem ? { problem } : { messages: value }
  }
  for (const [language, messages] of Object.entries(value)) {
    const problem = flatProblem(messages, `${language}.`)
    if (problem) return { problem: problem.code === 'not_flat_map' ? { code: 'not_flat_map', detail: language } : problem }
  }
  return { messages: value }
}

/** The problem in one line, in the requested language (`es` or `en`). */
export function describeMessageProblem(problem, language = 'en') {
  const es = language === 'es'
  const detail = problem.detail ? ` (${problem.detail})` : ''
  switch (problem.code) {
    case 'invalid_json':
      return (es ? 'no es JSON válido' : 'is not valid JSON') + detail
    case 'not_object':
      return es ? 'debe ser un mapa de textos, no otra cosa (p. ej. null, una lista o un texto)' : 'must be a map of texts, not something else (e.g. null, a list or a string)'
    case 'not_flat_map':
      return (es ? 'cada idioma debe ser un mapa plano de textos' : 'each language must be a flat map of texts') + detail
    case 'not_text':
      return (es ? 'todo valor debe ser un texto' : 'every value must be a text') + detail
    default:
      return problem.code
  }
}

// Long texts (a notice of `npm run check`, never a failure): a button or menu text of more than 4 words, or an
// interface sentence of more than 20, in any language. Words are counted with `Intl.Segmenter` (word granularity), so
// languages without spaces (Chinese) count by their words too.
export const LONG_TEXT_LIMITS = { label: 4, sentence: 20 }

/** The words of `text` in `language` (a BCP 47 tag such as `es` or `zh-CN`). Placeholders (`{total}`) and markup (`<b>`) do not count. */
export function wordCount(text, language) {
  const plain = String(text).replace(/\{[^{}]*\}/g, ' ').replace(/<[^<>]*>/g, ' ')
  let segmenter
  try {
    segmenter = new Intl.Segmenter(language, { granularity: 'word' })
  } catch {
    segmenter = new Intl.Segmenter('en', { granularity: 'word' })
  }
  let count = 0
  for (const part of segmenter.segment(plain)) if (part.isWordLike) count += 1
  return count
}

/**
 * The long ones among `entries`, each `{ file, key, language, text, kind }` with `kind` `label` (a button or menu text)
 * or `sentence` (any other text). Returns `{ file, key, language, words, limit, kind }` for each one over its limit.
 */
export function longTextFindings(entries) {
  const findings = []
  for (const { file, key, language, text, kind } of entries) {
    const limit = LONG_TEXT_LIMITS[kind]
    const words = wordCount(text, language)
    if (words > limit) findings.push({ file, key, language, words, limit, kind })
  }
  return findings
}
