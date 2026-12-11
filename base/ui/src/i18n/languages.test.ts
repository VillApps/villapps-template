import { describe, expect, it } from 'vitest'
import ar from './messages.ar.json'
import en from './messages.en.json'
import es from './messages.es.json'
import hi from './messages.hi.json'
import ru from './messages.ru.json'
import zh from './messages.zh-CN.json'
import { buildCatalog, languagesOf } from './catalog'

type Messages = Record<string, string>

const NUEVOS: Record<string, { messages: Messages; escritura: RegExp }> = {
  'zh-CN': { messages: zh, escritura: /\p{Script=Han}/u },
  ru: { messages: ru, escritura: /\p{Script=Cyrillic}/u },
  hi: { messages: hi, escritura: /\p{Script=Devanagari}/u },
  ar: { messages: ar, escritura: /\p{Script=Arabic}/u },
}

/** The `{name}` placeholders of a message, without repeats and in alphabetical order. */
const marcadores = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort()

// Messages that by nature are written the same as in es or en. The expected value is fixed per language and key:
// any other message equal to the es or en one fails, and these fail if their value changes.
const IGUAL_POR_NATURALEZA: Record<string, Record<string, string>> = {
  // Only placeholders and symbols: there are no words to translate.
  '*': { 'form.edit': '{title} · #{id}', 'keeping.by': '#{id} · {by}, {at}' },
  // "AI" stays in Latin script (that is how the desktop app writes it in Chinese and Hindi); it matches English.
  'zh-CN': { 'activity.who.ai': 'AI', 'activity.who.ai_named': 'AI · {name}', 'keeping.by': '#{id} · {by}，{at}' },
  hi: { 'activity.who.ai': 'AI', 'activity.who.ai_named': 'AI · {name}' },
  // Russian writes "№" instead of "#".
  ru: { 'form.edit': '{title} · №{id}', 'keeping.by': '№{id} · {by}, {at}' },
  ar: { 'keeping.by': '#{id} · {by}، {at}' },
}
// Messages without letters of the language's script (symbols, placeholders or Latin acronyms), also with their value fixed.
const SIN_LETRAS_PROPIAS: Record<string, Record<string, string>> = {
  '*': { 'form.edit': '{title} · #{id}', 'keeping.by': '#{id} · {by}, {at}' },
  'zh-CN': { 'activity.who.ai': 'AI', 'activity.who.ai_named': 'AI · {name}', 'keeping.by': '#{id} · {by}，{at}' },
  hi: { 'activity.who.ai': 'AI', 'activity.who.ai_named': 'AI · {name}' },
  // "№" is a symbol, not a letter.
  ru: { 'column.id': '№', 'form.edit': '{title} · №{id}', 'keeping.by': '№{id} · {by}, {at}' },
  ar: { 'keeping.by': '#{id} · {by}، {at}' },
}
// A plural form (`key.one`, `key.few`…) is written only in the languages that ask for it: where the bare text already
// serves for any quantity ("Записей: {total}") it is not needed.
const esForma = (key: string, es: Messages) => {
  const found = /^(.+)\.(zero|one|two|few|many)$/.exec(key)
  return found !== null && found[1]! in es
}
const excepcion = (tabla: Record<string, Record<string, string>>, language: string, key: string): string | undefined =>
  tabla[language]?.[key] ?? tabla['*']?.[key]

/**
 * The problems of a translated dictionary against es (source) and en (contrast): keys, placeholders, empty values,
 * texts that stayed in es or en, and texts without letters of the language's script. Each problem names the key.
 */
function problemas(language: string, escritura: RegExp, messages: Messages, es: Messages, en: Messages): string[] {
  const out: string[] = []
  const faltan = Object.keys(es).filter((k) => !(k in messages) && !esForma(k, es))
  const sobran = Object.keys(messages).filter((k) => !(k in es))
  if (faltan.length) out.push(`faltan claves: ${faltan.join(', ')}`)
  if (sobran.length) out.push(`sobran claves: ${sobran.join(', ')}`)
  for (const [key, text] of Object.entries(messages)) {
    if (!(key in es)) continue
    if (text.trim().length === 0) out.push(`${key}: vacío`)
    if (marcadores(text).join() !== marcadores(es[key]!).join()) out.push(`${key}: marcadores distintos de es`)
    const igual = excepcion(IGUAL_POR_NATURALEZA, language, key)
    if (igual !== undefined) {
      if (text !== igual) out.push(`${key}: debía ser «${igual}»`)
    } else if (text === es[key] || text === en[key]) out.push(`${key}: igual al de es o en`)
    const sinLetras = excepcion(SIN_LETRAS_PROPIAS, language, key)
    if (sinLetras !== undefined) {
      if (text !== sinLetras) out.push(`${key}: debía ser «${sinLetras}»`)
    } else if (!escritura.test(text)) out.push(`${key}: sin letras de su escritura`)
  }
  return out
}

describe('the four new interface languages', () => {
  it('the catalog offers the six app languages', () => {
    expect(languagesOf(buildCatalog()).sort()).toEqual(['ar', 'en', 'es', 'hi', 'ru', 'zh-CN'])
  })

  for (const [language, { messages, escritura }] of Object.entries(NUEVOS)) {
    describe(language, () => {
      it('is complete against es: keys, placeholders, no empty values, no leftovers from es or en and with its script', () => {
        expect(problemas(language, escritura, messages, es, en)).toEqual([])
      })
    })
  }

  it('the texts of each base field type pass the same checks in the six languages', () => {
    const files = import.meta.glob<string>('../../../field-types/*/messages.json', { eager: true, query: '?raw', import: 'default' })
    expect(Object.keys(files).length).toBeGreaterThan(0)
    for (const [path, raw] of Object.entries(files)) {
      const byLanguage = JSON.parse(raw) as Record<string, Messages | undefined>
      // es and en are mandatory: without them there is nothing to compare against.
      expect([path, 'es', typeof byLanguage.es]).toEqual([path, 'es', 'object'])
      expect([path, 'en', typeof byLanguage.en]).toEqual([path, 'en', 'object'])
      for (const [language, { escritura }] of Object.entries(NUEVOS)) {
        const messages = byLanguage[language]
        expect([path, language, typeof messages]).toEqual([path, language, 'object'])
        expect([path, language, problemas(language, escritura, messages!, byLanguage.es!, byLanguage.en!)]).toEqual([path, language, []])
      }
    }
  })
})
