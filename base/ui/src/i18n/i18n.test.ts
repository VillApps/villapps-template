import { describe, expect, it } from 'vitest'
import en from './messages.en.json'
import es from './messages.es.json'
import { buildCatalog, buildCatalogWithProblems, shortPath } from './catalog'
import { makeValue } from './I18n'
import { localize, pickLanguage } from './localize'

describe('texts with fallback', () => {
  it('the base Spanish and English have the same keys', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort())
  })

  it('an atom text falls back to the app language and then to the first one available', () => {
    const text = { en: 'Notes', es: 'Notas' }
    expect(localize(text, 'es', 'en')).toBe('Notas')
    expect(localize(text, 'fr', 'en')).toBe('Notes')
    expect(localize(text, 'fr', 'de')).toBe('Notes')
    expect(localize({ pt: 'Notas' }, 'fr', 'en')).toBe('Notas')
    expect(localize('Plano', 'es', 'en')).toBe('Plano')
    expect(localize(undefined, 'es', 'en')).toBe('')
  })

  it('an untranslated message shows in the app language, then in English, and never empty', () => {
    const catalog = { en: { a: 'A in English', b: 'B in English' }, es: { a: 'A en español' }, pt: {} }
    expect(makeValue(catalog, 'es', 'en').t('a')).toBe('A en español')
    expect(makeValue(catalog, 'es', 'en').t('b')).toBe('B in English')
    expect(makeValue(catalog, 'pt', 'es').t('a')).toBe('A en español')
    expect(makeValue(catalog, 'es', 'en').t('missing.key')).toBe('missing.key')
    expect(makeValue({ en: { x: 'Hi {name}' } }, 'en', 'en').t('x', { name: 'Ana' })).toBe('Hi Ana')
  })

  it('a quantity uses its language\'s plural form and, without it, the bare text', () => {
    const catalog = buildCatalog()
    const total = (language: string, n: number) => makeValue(catalog, language, 'en').t('list.total', { total: n })
    expect([0, 1, 2, 21].map((n) => total('es', n))).toEqual(['0 registros', '1 registro', '2 registros', '21 registros'])
    expect([0, 1, 2].map((n) => total('en', n))).toEqual(['0 records', '1 record', '2 records'])
    expect([1, 2, 5, 21].map((n) => total('ru', n))).toEqual(['Записей: 1', 'Записей: 2', 'Записей: 5', 'Записей: 21'])
    expect([1, 2, 11].map((n) => total('ar', n))).toEqual(['عدد السجلات: 1', 'عدد السجلات: 2', 'عدد السجلات: 11'])
    expect([1, 2].map((n) => total('zh-CN', n))).toEqual(['共 1 条记录', '共 2 条记录'])
    expect([1, 2].map((n) => total('hi', n))).toEqual(['कुल 1 रिकॉर्ड', 'कुल 2 रिकॉर्ड'])
    expect(makeValue(catalog, 'es', 'en').t('function.selected', { n: 1 })).toBe('1 elegido')
    const own = { ru: { x: '{n} записи', 'x.one': '{n} запись', 'x.many': '{n} записей' }, no_es_idioma: { x: '{n} x', 'x.one': '{n} uno' } }
    expect([1, 3, 5, 21].map((n) => makeValue(own, 'ru', 'en').t('x', { n }))).toEqual(['1 запись', '3 записи', '5 записей', '21 запись'])
    expect(makeValue(own, 'no_es_idioma', 'en').t('x', { n: 1 })).toBe('1 uno')
  })

  it('picks the language by its primary part (es-MX → es)', () => {
    expect(pickLanguage(['es-MX', 'en'], ['en', 'es'], 'en')).toBe('es')
    expect(pickLanguage(['fr'], ['en', 'es'], 'en')).toBe('en')
    expect(pickLanguage([undefined], ['en'], 'en')).toBe('en')
  })

  it('the texts of each field type and of the app are gathered by being in their folder, and the app can override the base ones', () => {
    const catalog = buildCatalog({ app: { en: { 'list.empty': 'Nothing here yet.' } }, fieldTypes: [{ en: { 'field.custom.x': 'X' } }] })
    expect(catalog.en!['notice.engine']).toBe('The app could not be read from the engine.')
    expect(catalog.es!['field.boolean.yes']).toBe('Sí')
    expect(catalog.en!['list.empty']).toBe('Nothing here yet.')
    expect(catalog.en!['field.custom.x']).toBe('X')
  })
})

describe('malformed text files · each own piece fails in its own place', () => {
  const sources = {
    app: {
      '/work/app/messages/en.json': '{ "own.hello": "Hello", "list.empty": "Nothing yet." }',
      '/work/app/messages/es.json': '{ "own.hello": "Hola", ',
      '/work/app/messages/fr.json': 'null',
      '/work/app/messages/pt.json': '[ "a" ]',
      '/work/app/messages/de.json': '{ "own.hello": { "nested": "x" } }',
    },
    appFieldTypes: {
      '/work/app/field-types/stars/messages.json': '{ "en": { "stars.label": "Stars" } }',
      '/work/app/field-types/rating/messages.json': '{ "en": "no es un mapa" }',
      '/work/app/field-types/broken/messages.json': 'nope',
    },
    fieldTypes: { '/work/base/field-types/choice/messages.json': '{ "en": { "field.base.x": "X" } }' },
  }

  it('a broken file, null, a list or a non-text value is skipped with its notice (file and what is wrong) and the rest of the texts load', () => {
    const { catalog, problems } = buildCatalogWithProblems({}, sources)
    // The good loaded: the base, the base's field type, the good own one and the app's good language.
    expect(catalog.en!['own.hello']).toBe('Hello')
    expect(catalog.en!['list.empty']).toBe('Nothing yet.')
    expect(catalog.en!['stars.label']).toBe('Stars')
    expect(catalog.en!['field.base.x']).toBe('X')
    expect(catalog.en!['notice.engine']).toBe('The app could not be read from the engine.')
    // The bad contributed nothing: neither an empty language nor half a file.
    expect(Object.keys(catalog).sort()).toEqual(['ar', 'en', 'es', 'hi', 'ru', 'zh-CN'])
    expect(catalog.es!['own.hello']).toBeUndefined()
    expect(problems.map((p) => [p.file, p.code, p.detail.length > 0]).sort()).toEqual(
      [
        ['app/messages/de.json', 'not_text', true],
        ['app/messages/es.json', 'invalid_json', true],
        ['app/messages/fr.json', 'not_object', false],
        ['app/messages/pt.json', 'not_object', false],
        ['app/field-types/broken/messages.json', 'invalid_json', true],
        ['app/field-types/rating/messages.json', 'not_flat_map', true],
      ].sort(),
    )
    expect(problems.find((p) => p.file === 'app/messages/de.json')!.detail).toBe('own.hello')
  })

  it('with everything in order there are no notices, and the texts of this repository\'s app read without problems', () => {
    expect(buildCatalogWithProblems({}, { app: { '/x/app/messages/en.json': '{ "a": "b" }' } }).problems).toEqual([])
    expect(buildCatalogWithProblems().problems).toEqual([])
  })

  it('the notice path is the one seen by whoever edits, from app/ or base/', () => {
    expect(shortPath('/Users/x/proj/app/messages/en.json')).toBe('app/messages/en.json')
    expect(shortPath('C:\\proj\\app\\field-types\\stars\\messages.json')).toBe('app/field-types/stars/messages.json')
    expect(shortPath('/Users/x/proj/base/field-types/date/messages.json')).toBe('base/field-types/date/messages.json')
  })
})
