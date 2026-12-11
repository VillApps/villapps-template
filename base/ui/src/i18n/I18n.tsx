import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react'
import { buildCatalogWithProblems, languagesOf, type Catalog, type MessageProblem } from './catalog'
import { directionOf } from './direction'
import { localize } from './localize'
import type { LocalizedText } from '../../../sdk'

export type Translate = (key: string, params?: Record<string, string | number>) => string

interface I18nValue {
  language: string
  appLanguage: string
  t: Translate
  /** Text of an atom (a string or a per-language map) in the person's language. */
  text: (value: LocalizedText | undefined | null) => string
  /** The app's text files that could not be read and were skipped (the page reports them). */
  problems: MessageProblem[]
}

const { catalog: defaultCatalog, problems: defaultProblems } = buildCatalogWithProblems()
const I18nContext = createContext<I18nValue>(makeValue(defaultCatalog, 'en', 'en', defaultProblems))

const plurals = new Map<string, Intl.PluralRules>()
function pluralOf(language: string, count: number): string {
  let rules = plurals.get(language)
  if (!rules) {
    try {
      rules = new Intl.PluralRules(language)
    } catch {
      // The name of a text file that is not a language: it is read as English.
      rules = new Intl.PluralRules('en')
    }
    plurals.set(language, rules)
  }
  return rules.select(count)
}

/** Message in the requested language; if missing, the app's, then English, then Spanish, and finally the key. */
export function makeValue(catalog: Catalog, language: string, appLanguage: string, problems: MessageProblem[] = []): I18nValue {
  const order = [language, language.split('-')[0]!, appLanguage, 'en', 'es']
  const t: Translate = (key, params) => {
    let message: string | undefined
    const count = params?.n ?? params?.total
    for (const lang of order) {
      const messages = catalog[lang]
      if (!messages) continue
      // With a quantity, the form its language asks for (`key.one`, `key.few`…) if it is written; otherwise, the bare key.
      if (typeof count === 'number') message = messages[`${key}.${pluralOf(lang, count)}`]
      message ??= messages[key]
      if (message !== undefined) break
    }
    message ??= key
    if (!params) return message
    return message.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
  }
  return { language, appLanguage, t, text: (value) => localize(value, language, appLanguage), problems }
}

export function I18nProvider(props: { language: string; appLanguage: string; catalog?: Catalog; problems?: MessageProblem[]; children: ReactNode }) {
  const catalog = props.catalog ?? defaultCatalog
  const problems = props.problems ?? (props.catalog ? [] : defaultProblems)
  const value = useMemo(() => makeValue(catalog, props.language, props.appLanguage, problems), [catalog, props.language, props.appLanguage, problems])
  // The language and its direction belong to the whole document: the browser, screen readers and styles read them.
  useLayoutEffect(() => {
    document.documentElement.lang = props.language
    document.documentElement.dir = directionOf(props.language)
  }, [props.language])
  return <I18nContext.Provider value={value}>{props.children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  return useContext(I18nContext)
}

/** `t('key', { param })`: interface text in the person's language, with fallback. */
export function useT(): Translate {
  return useContext(I18nContext).t
}

export { defaultCatalog, languagesOf }
