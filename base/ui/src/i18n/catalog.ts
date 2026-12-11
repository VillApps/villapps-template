import { parseMessageFile } from '../../../bin/messages.mjs'
import type { MessageProblemInfo } from '../../../bin/messages.mjs'
import baseEs from './messages.es.json'
import baseEn from './messages.en.json'
import baseZh from './messages.zh-CN.json'
import baseRu from './messages.ru.json'
import baseHi from './messages.hi.json'
import baseAr from './messages.ar.json'

export type Messages = Record<string, string>
export type Catalog = Record<string, Messages>

/** A text file that could not be read: which one it is (path from `app/` or `base/`) and what is wrong with it. */
export interface MessageProblem extends MessageProblemInfo {
  file: string
}

/** The app's texts, unparsed: path and content of each file (both the real ones and the tests' come from here). */
export interface MessageSources {
  /** `base/field-types/<type>/messages.json`: one map per language. */
  fieldTypes?: Record<string, string>
  /** `app/field-types/<type>/messages.json`: one map per language. */
  appFieldTypes?: Record<string, string>
  /** `app/messages/<language>.json`: a flat map; the language comes from the name. */
  app?: Record<string, string>
}

// The text files are read as text and interpreted here, not as JSON modules: that way a bad one (broken JSON, `null`,
// a value that is not text) is skipped with its notice instead of bringing down the entry module and with it the whole page.
// The texts of each field type travel in its folder (`messages.json`: one map per language) and the app's in
// `app/messages/<language>.json`. They are discovered by being there; there is no index to edit.
const globbed: Required<MessageSources> = {
  fieldTypes: import.meta.glob<string>('../../../field-types/*/messages.json', { eager: true, query: '?raw', import: 'default' }),
  appFieldTypes: import.meta.glob<string>('@villapps-app/field-types/*/messages.json', { eager: true, query: '?raw', import: 'default' }),
  app: import.meta.glob<string>('@villapps-app/messages/*.json', { eager: true, query: '?raw', import: 'default' }),
}

function merge(into: Catalog, language: string, messages: Messages) {
  into[language] = { ...(into[language] ?? {}), ...messages }
}

/** The path as seen by whoever edits: from `app/` (or `base/`), with forward slashes. */
export function shortPath(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  const own = /(?:^|\/)(app\/(?:messages|field-types)\/.*)$/.exec(normalized)
  if (own) return own[1]!
  const base = /(?:^|\/)(base\/field-types\/.*)$/.exec(normalized)
  if (base) return base[1]!
  const inBase = /(?:^|\/)(field-types\/[^/]+\/messages\.json)$/.exec(normalized)
  return inBase ? `base/${inBase[1]}` : normalized
}

/**
 * The interface texts and the problems of the files that could not be read (which are skipped: the rest loads).
 * Base < the base's field types < own field types < the app's texts (the app can change any of them).
 */
export function buildCatalogWithProblems(
  extra: { fieldTypes?: Array<Record<string, Messages>>; app?: Record<string, Messages> } = {},
  sources: MessageSources = globbed,
): { catalog: Catalog; problems: MessageProblem[] } {
  const catalog: Catalog = {}
  const problems: MessageProblem[] = []
  merge(catalog, 'es', baseEs)
  merge(catalog, 'en', baseEn)
  merge(catalog, 'zh-CN', baseZh)
  merge(catalog, 'ru', baseRu)
  merge(catalog, 'hi', baseHi)
  merge(catalog, 'ar', baseAr)

  const read = (files: Record<string, string> | undefined, shape: 'flat' | 'by-language') => {
    const out: Array<{ path: string; messages: Record<string, unknown> }> = []
    for (const [path, text] of Object.entries(files ?? {})) {
      const parsed = parseMessageFile(text, shape)
      if (parsed.problem) problems.push({ file: shortPath(path), ...parsed.problem })
      else out.push({ path, messages: parsed.messages })
    }
    return out
  }
  const perLanguage = [
    ...read(sources.fieldTypes, 'by-language'),
    ...read(sources.appFieldTypes, 'by-language'),
  ].map((f) => f.messages as Record<string, Messages>)
  for (const each of [...perLanguage, ...(extra.fieldTypes ?? [])]) for (const [language, messages] of Object.entries(each)) merge(catalog, language, messages)
  for (const { path, messages } of read(sources.app, 'flat')) {
    const language = /([^/\\]+)\.json$/.exec(path)?.[1]
    if (language) merge(catalog, language, messages as Messages)
  }
  for (const [language, messages] of Object.entries(extra.app ?? {})) merge(catalog, language, messages)
  return { catalog, problems }
}

export function buildCatalog(extra: { fieldTypes?: Array<Record<string, Messages>>; app?: Record<string, Messages> } = {}): Catalog {
  return buildCatalogWithProblems(extra).catalog
}

export function languagesOf(catalog: Catalog): string[] {
  return Object.keys(catalog)
}
