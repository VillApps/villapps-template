import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buttonMessageKeys, collectTextEntries, describeLongText } from './long-texts.mjs'

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function write(path: string, value: unknown) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, JSON.stringify(value))
}

function buildApp() {
  const folder = mkdtempSync(join(tmpdir(), 'long-texts-'))
  folders.push(folder)
  const app = join(folder, 'app')
  write(join(app, 'messages', 'es.json'), { 'orders.title': 'Pedidos', 'orders.button.save': 'Guardar el pedido', 'x.actions.go': 'Ir', n: 3 })
  write(join(app, 'field-types', 'rating', 'messages.json'), { en: { hint: 'Rate it', 'menu.open': 'Open' }, es: { hint: 'Califícalo' } })
  write(join(app, 'menus', 'main.json'), {
    kind: 'menu',
    id: 'app.main',
    entries: [{ label: { en: 'Orders', es: 'Pedidos' }, screen: 'screen:a' }, { label: 'Group', items: [{ label: 'Inner', screen: 'screen:b' }] }],
    home: { accesses: [{ screen: 'screen:a', label: 'Big access' }, { screen: 'screen:b' }] },
  })
  write(join(app, 'screens', 'orders', 'screen.json'), {
    title: { en: 'Not a button' },
    capture: { sequences: [{ id: 'a', name: { en: 'Scan the box', es: 'Escanear caja' }, steps: [] }], update: [{ id: 'b', name: 'Update', steps: [] }] },
  })
  return app
}

describe('collectTextEntries', () => {
  it('reads the messages as sentences, or labels when the key has a button segment', () => {
    const entries = collectTextEntries(buildApp())
    expect(entries).toContainEqual({ file: 'app/messages/es.json', key: 'orders.title', language: 'es', text: 'Pedidos', kind: 'sentence' })
    expect(entries).toContainEqual({ file: 'app/messages/es.json', key: 'orders.button.save', language: 'es', text: 'Guardar el pedido', kind: 'label' })
    expect(entries).toContainEqual({ file: 'app/messages/es.json', key: 'x.actions.go', language: 'es', text: 'Ir', kind: 'label' })
    expect(entries.some((e) => e.key === 'n')).toBe(false)
  })

  it('reads the messages of the field types by language', () => {
    const entries = collectTextEntries(buildApp()).filter((e) => e.file === 'app/field-types/rating/messages.json')
    expect(entries).toEqual([
      { file: 'app/field-types/rating/messages.json', key: 'hint', language: 'en', text: 'Rate it', kind: 'sentence' },
      { file: 'app/field-types/rating/messages.json', key: 'menu.open', language: 'en', text: 'Open', kind: 'label' },
      { file: 'app/field-types/rating/messages.json', key: 'hint', language: 'es', text: 'Califícalo', kind: 'sentence' },
    ])
  })

  it('reads menu entries, group items and home accesses as labels per language', () => {
    const entries = collectTextEntries(buildApp()).filter((e) => e.file === 'app/menus/main.json')
    expect(entries.every((e) => e.kind === 'label')).toBe(true)
    expect(entries.map((e) => `${e.key}|${e.language}|${e.text}`)).toEqual([
      'entries.0.label|en|Orders',
      'entries.0.label|es|Pedidos',
      'entries.1.label|en|Group',
      'entries.1.items.0.label|en|Inner',
      'home.accesses.0.label|en|Big access',
    ])
  })

  it('reads the buttons of the screens and not their titles', () => {
    const entries = collectTextEntries(buildApp(), 'es').filter((e) => e.file === 'app/screens/orders/screen.json')
    expect(entries.map((e) => `${e.key}|${e.language}|${e.text}`)).toEqual([
      'capture.sequences.0.name|en|Scan the box',
      'capture.sequences.0.name|es|Escanear caja',
      'capture.update.0.name|es|Update',
    ])
    expect(entries.every((e) => e.kind === 'label')).toBe(true)
  })

  it('returns nothing for an empty app folder', () => {
    const folder = mkdtempSync(join(tmpdir(), 'long-texts-'))
    folders.push(folder)
    expect(collectTextEntries(join(folder, 'app'))).toEqual([])
  })
})

describe('buttons found in the views', () => {
  function appWithView(view: string) {
    const app = buildApp()
    write(join(app, 'messages', 'en.json'), {
      'x.save': 'Save', 'x.close': 'Close', 'x.intro': 'Intro', 'x.both': 'Both', 'x.opt': 'Option', 'x.toast': 'Toast', 'x.link': 'Link', 'x.piece': 'Piece', 'x.chip': 'Chip', 'x.empty': 'Nothing yet',
    })
    mkdirSync(join(app, 'screens', 'a'), { recursive: true })
    writeFileSync(join(app, 'screens', 'a', 'View.tsx'), view)
    return app
  }
  const view = `export function View() {
    const t = useT()
    return (<div>
      <button type="button" onClick={() => toast(t('x.toast'))}>{t('x.save')}</button>
      <button aria-label={t('x.close')}>X</button>
      <p>{t('x.intro')}</p>
      <button>{t('x.both')}</button><p>{t('x.both')}</p>
      <select><option>{t('x.opt')}</option></select>
      <a className="button primary" href="#">{t('x.link')}</a>
      <Button kind="primary">{t('x.piece')}</Button><Chip onRemove={() => {}}>{t('x.chip')}</Chip>
      <Empty title={t('x.empty')} />
    </div>)
  }`

  it('finds the keys used as button text or aria-label, and keeps the rest as sentences', () => {
    const app = appWithView(view)
    expect([...buttonMessageKeys(app)].sort()).toEqual(['x.both', 'x.chip', 'x.close', 'x.link', 'x.piece', 'x.save'])
    const kinds = Object.fromEntries(collectTextEntries(app).filter((e) => e.language === 'en' && e.key.startsWith('x.')).map((e) => [e.key, e.kind]))
    expect(kinds).toEqual({ 'x.save': 'label', 'x.close': 'label', 'x.intro': 'sentence', 'x.both': 'label', 'x.opt': 'sentence', 'x.toast': 'sentence', 'x.link': 'label', 'x.piece': 'label', 'x.chip': 'label', 'x.empty': 'sentence' })
  })

  it('counts the sample screen keys of the example app as labels, also inside the `Button` piece', () => {
    const example = join(__dirname, '..', 'example', 'app')
    const keys = buttonMessageKeys(example)
    for (const key of ['example.sample_normal', 'example.sample_danger', 'example.sample_add_file']) expect(keys.has(key)).toBe(true)
    expect(keys.has('example.sample_no_files')).toBe(false)
  })
})

describe('describeLongText', () => {
  const finding = { file: 'app/messages/es.json', key: 'a.button', language: 'es', words: 6, limit: 4, kind: 'label' as const }
  it('says it in one line in each language', () => {
    expect(describeLongText(finding, 'es')).toBe('app/messages/es.json: a.button (es): 6 palabras, el límite es 4')
    expect(describeLongText(finding, 'en')).toBe('app/messages/es.json: a.button (es): 6 words, the limit is 4')
  })
})
