// The disk side of the long-text notice: collects the texts an app shows (`app/messages`, the messages of its field
// types, its menu entries and the buttons of its screens) as entries for `longTextFindings` (messages.mjs).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, relative } from 'node:path'

// A message key with one of these segments between dots (`orders.button.save`) is a button or menu text.
const LABEL_SEGMENTS = new Set(['button', 'buttons', 'action', 'actions', 'menu'])

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return undefined // unreadable files are reported by the message-file check, not here
  }
}

function jsonFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
}

function isMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function messageKind(key, buttonKeys) {
  return buttonKeys.has(key) || key.split('.').some((segment) => LABEL_SEGMENTS.has(segment)) ? 'label' : 'sentence'
}

function flatEntries(file, language, map, entries, buttonKeys) {
  if (!isMap(map)) return
  for (const [key, text] of Object.entries(map)) {
    if (typeof text === 'string') entries.push({ file, key, language, text, kind: messageKind(key, buttonKeys) })
  }
}

function viewFiles(dir, found = []) {
  if (!existsSync(dir)) return found
  for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, item.name)
    if (item.isDirectory()) {
      if (item.name !== 'node_modules') viewFiles(path, found)
    } else if (item.name.endsWith('.tsx') && !/\.test\.tsx$/.test(item.name)) found.push(path)
  }
  return found
}

/**
 * The message keys the views of `appDir` use as button texts: a literal key given to `t('…')` inside a
 * `<button>`, an element with `role="button"`, an `<a>` whose className has "button" or the base's `Button` and `Chip`
 * pieces (children or an attribute such as `aria-label`). A key used on a button and also elsewhere is still a button text: it has to fit on the button.
 */
export function buttonMessageKeys(appDir) {
  const ts = createRequire(import.meta.url)('typescript')
  const asButton = new Set()

  const attributeText = (attributes, name) => {
    for (const attribute of attributes.properties) {
      if (!ts.isJsxAttribute(attribute) || attribute.name.getText() !== name) continue
      const value = attribute.initializer
      if (value && ts.isStringLiteral(value)) return value.text
      if (value && ts.isJsxExpression(value) && value.expression && ts.isStringLiteralLike(value.expression)) return value.expression.text
      return value ? value.getText() : ''
    }
    return undefined
  }
  // 'button' for a button, 'other' for an element that is not (an option), undefined when it says nothing.
  const elementRole = (element) => {
    const tag = element.tagName.getText()
    if (tag === 'option') return 'other'
    if (tag === 'button' || tag === 'Button' || tag === 'Chip' || attributeText(element.attributes, 'role') === 'button') return 'button'
    if (tag === 'a' && /\bbutton\b/.test(attributeText(element.attributes, 'className') ?? '')) return 'button'
    return undefined
  }
  const insideButton = (call) => {
    for (let node = call.parent; node; node = node.parent) {
      // an event handler is code, not the text the element shows
      if (ts.isFunctionLike(node) && node.parent && ts.isJsxExpression(node.parent) && ts.isJsxAttribute(node.parent.parent)) return false
      if (ts.isFunctionLike(node) && !ts.isJsxExpression(node.parent) && !ts.isCallExpression(node.parent)) return false
      const element = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : undefined
      const role = element && elementRole(element)
      if (role) return role === 'button'
    }
    return false
  }

  for (const path of viewFiles(appDir)) {
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      continue // the check of the views reports unreadable files
    }
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
        const [first] = node.arguments
        if (first && ts.isStringLiteralLike(first) && insideButton(node)) asButton.add(first.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return asButton
}

// A text that is a plain string (app language) or a map from language to text, as an entry per language.
function localizedEntries(file, key, value, appLanguage, entries) {
  if (typeof value === 'string') entries.push({ file, key, language: appLanguage, text: value, kind: 'label' })
  else if (isMap(value)) {
    for (const [language, text] of Object.entries(value)) {
      if (typeof text === 'string') entries.push({ file, key, language, text, kind: 'label' })
    }
  }
}

/**
 * The text entries of the app folder `appDir` (`<folder>/app`): `{ file, key, language, text, kind }`, with `file`
 * relative to the folder that holds `appDir`, as `npm run check` prints paths. Texts of the interface are `sentence`;
 * buttons and menu entries are `label`. A plain string without language is taken in `appLanguage` (default `en`).
 */
export function collectTextEntries(appDir, appLanguage = 'en') {
  const root = dirname(appDir)
  const rel = (path) => relative(root, path).split('\\').join('/')
  const entries = []
  const buttonKeys = buttonMessageKeys(appDir)

  const messages = join(appDir, 'messages')
  for (const name of jsonFiles(messages)) {
    const path = join(messages, name)
    flatEntries(rel(path), basename(name, '.json'), readJson(path), entries, buttonKeys)
  }

  const fieldTypes = join(appDir, 'field-types')
  if (existsSync(fieldTypes)) {
    for (const type of readdirSync(fieldTypes).sort()) {
      const path = join(fieldTypes, type, 'messages.json')
      const byLanguage = existsSync(path) ? readJson(path) : undefined
      if (!isMap(byLanguage)) continue
      for (const [language, map] of Object.entries(byLanguage)) flatEntries(rel(path), language, map, entries, buttonKeys)
    }
  }

  const menus = join(appDir, 'menus')
  for (const name of jsonFiles(menus)) {
    const path = join(menus, name)
    const menu = readJson(path) // an unreadable menu is reported by the menu engine, not here
    if (!isMap(menu)) continue
    const file = rel(path)
    const labelOf = (key, item) => isMap(item) && localizedEntries(file, key, item.label, appLanguage, entries)
    ;(Array.isArray(menu.entries) ? menu.entries : []).forEach((entry, i) => {
      labelOf(`entries.${i}.label`, entry)
      if (isMap(entry) && Array.isArray(entry.items)) entry.items.forEach((item, j) => labelOf(`entries.${i}.items.${j}.label`, item))
    })
    const accesses = isMap(menu.home) && Array.isArray(menu.home.accesses) ? menu.home.accesses : []
    accesses.forEach((access, i) => labelOf(`home.accesses.${i}.label`, access))
  }

  // The buttons of a screen are its capture sequences (`capture.sequences` and `capture.update`, text in `name`).
  const screens = join(appDir, 'screens')
  if (existsSync(screens)) {
    for (const folder of readdirSync(screens).sort()) {
      const path = join(screens, folder, 'screen.json')
      const screen = existsSync(path) ? readJson(path) : undefined // an unreadable screen is reported by the screen engine
      if (!isMap(screen) || !isMap(screen.capture)) continue
      for (const list of ['sequences', 'update']) {
        const sequences = Array.isArray(screen.capture[list]) ? screen.capture[list] : []
        sequences.forEach((sequence, i) => {
          if (isMap(sequence)) localizedEntries(rel(path), `capture.${list}.${i}.name`, sequence.name, appLanguage, entries)
        })
      }
    }
  }
  return entries
}

/** The finding in one line, in the requested language (`es` or `en`). */
export function describeLongText(finding, language = 'en') {
  const { file, key, language: textLanguage, words, limit } = finding
  const where = `${file}: ${key} (${textLanguage})`
  return language === 'es' ? `${where}: ${words} palabras, el límite es ${limit}` : `${where}: ${words} words, the limit is ${limit}`
}
