import Ajv2020 from 'ajv/dist/2020.js'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))

const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true })
ajv.addFormat('date-time', true)
for (const file of readdirSync(here).filter((f) => f.endsWith('.schema.json'))) ajv.addSchema(read(join(here, file)))
const schema = (name: string) => ajv.getSchema(`https://villapps.com/contract/v1/schemas/${name}.schema.json`)!

/**
 * What the file of the menu choice does with the browser storage that is not allowed, read from its syntax tree (comments
 * and text of messages do not count). It may use only `window.localStorage`, and its keys must all start with the
 * `villapps.menu.collapsed` prefix; nothing else of the browser's stores, nothing that looks like a session or a credential.
 */
function storageUseOf(source: string): string[] {
  const PREFIX = 'villapps.menu.collapsed'
  const problems: string[] = []
  const file = ts.createSourceFile('menuCollapsed.ts', source, ts.ScriptTarget.Latest, true)
  let prefixConstants = 0
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const name = node.text
      if (/token|session|credential|cookie|indexedDB/i.test(name)) problems.push(`identifier ${name}`)
      if (name === 'localStorage' && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node && node.parent.expression.getText(file) === 'window')) problems.push('localStorage out of window.localStorage')
    }
    if (ts.isStringLiteralLike(node) && /token|session|credential/i.test(node.text)) problems.push(`text ${node.text}`)
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'KEY') {
      if (node.initializer && ts.isStringLiteralLike(node.initializer) && node.initializer.text === PREFIX) prefixConstants++
      else problems.push('KEY is not the prefix')
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(getItem|setItem|removeItem|clear|key)$/.test(node.expression.name.text)) {
      const first = node.arguments[0]
      const startsWithKey = first !== undefined && ts.isTemplateExpression(first) && first.head.text === '' && ts.isIdentifier(first.templateSpans[0]!.expression) && first.templateSpans[0]!.expression.text === 'KEY' && first.templateSpans[0]!.literal.text.startsWith('.')
      if (!startsWithKey) problems.push(`${node.expression.name.text} with a key outside the prefix`)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  if (prefixConstants !== 1) problems.push('the prefix constant is not declared once')
  return problems
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git') continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}

describe('template atoms against the contract schemas', () => {
  it('the schemas copied into base/schemas compile', () => {
    for (const name of ['app', 'screen', 'query', 'menu', 'tool', 'field-type', 'common']) expect(schema(name)).toBeTruthy()
  })

  it('every atom in base/ and app/ passes its schema', () => {
    const checks: Array<[string, string]> = []
    for (const file of walk(join(root, 'base', 'field-types'))) if (file.endsWith('/type.json')) checks.push([file, 'field-type'])
    // The folder's app (if it has one) and the base's example.
    for (const appDir of [join(root, 'app'), join(root, 'base', 'example', 'app')]) {
      for (const file of walk(appDir)) {
        const rel = relative(appDir, file)
        if (rel === 'app.json') checks.push([file, 'app'])
        else if (/^screens\/[^/]+\/screen\.json$/.test(rel)) checks.push([file, 'screen'])
        else if (/^menus\/[^/]+\.json$/.test(rel)) checks.push([file, 'menu'])
        else if (/^queries\/[^/]+\.json$/.test(rel)) checks.push([file, 'query'])
        else if (/^tools\/[^/]+\.json$/.test(rel)) checks.push([file, 'tool'])
        else if (/^field-types\/[^/]+\/type\.json$/.test(rel)) checks.push([file, 'field-type'])
      }
    }
    expect(checks.length).toBeGreaterThanOrEqual(14)
    for (const [file, kind] of checks) {
      const validate = schema(kind)
      const ok = validate(read(file))
      expect(ok, `${relative(root, file)}: ${JSON.stringify(validate.errors)}`).toBe(true)
    }
  })

  it('the `$schema` hint of every file in the example and the base points to a schema that exists, of its kind', () => {
    const files = [...walk(join(root, 'base', 'example', 'app')), ...walk(join(root, 'base', 'field-types'))].filter((f) => f.endsWith('.json') && !f.endsWith('messages.json') && !f.endsWith('/en.json') && !f.endsWith('/es.json'))
    let hinted = 0
    for (const file of files) {
      const hint = read(file)['$schema']
      if (typeof hint !== 'string') continue
      hinted += 1
      const target = join(dirname(file), hint)
      expect(existsSync(target), `${relative(root, file)} apunta a ${hint}, que no existe`).toBe(true)
      expect(target.startsWith(here), `${relative(root, file)} debe apuntar a base/schemas`).toBe(true)
    }
    expect(hinted).toBeGreaterThanOrEqual(6)
  })

  it('a badly written atom is rejected with the rule (the engine reports the same in check)', () => {
    const validate = schema('screen')
    expect(validate({ kind: 'screen', id: 'app.x', title: 'x', table: 't', fields: [{ name: 'c', label: 'c', type: 'choice' }], list: { columns: ['id'] } })).toBe(false)
    expect(validate.errors?.some((e) => e.keyword === 'required' && e.params.missingProperty === 'options')).toBe(true)
  })

  it('the exemption of the menu file is narrow: any other use of storage there is rejected', () => {
    const ok = "const KEY = 'villapps.menu.collapsed'\nfunction f(app: string) { return window.localStorage.getItem(`${KEY}.${app}`) } // https://x.test"
    expect(storageUseOf(ok)).toEqual([])
    expect(storageUseOf(ok.replace('`${KEY}.${app}`', "'other'")).length).toBeGreaterThan(0)
    expect(storageUseOf(ok.replace('`${KEY}.${app}`', '`other.${app}`')).length).toBeGreaterThan(0)
    expect(storageUseOf(ok.replace('window.localStorage', 'window.sessionStorage')).length).toBeGreaterThan(0)
    expect(storageUseOf(ok.replace('getItem(`${KEY}.${app}`)', 'clear()')).length).toBeGreaterThan(0)
    expect(storageUseOf(ok + "\nconst t = window.localStorage.getItem(`${KEY}.session`)\nconst c = document.cookie").length).toBeGreaterThan(0)
    expect(storageUseOf(ok.replace("'villapps.menu.collapsed'", "'villapps.other'")).length).toBeGreaterThan(0)
  })

  it('the base never stores the engine session on disk or in the browser', () => {
    const offenders: string[] = []
    // The one browser store of the base: a boolean of the person's view choice (the menu in icons). It holds no
    // session, token or data of the engine, and this very check keeps that true for it.
    const VIEW_CHOICE = 'base/ui/src/shell/menuCollapsed.ts'
    expect(storageUseOf(readFileSync(join(root, VIEW_CHOICE), 'utf8'))).toEqual([])
    for (const file of [...walk(join(root, 'base')), ...walk(join(root, 'app'))]) {
      if (relative(root, file) === VIEW_CHOICE) continue
      if (!/\.(ts|tsx|mjs|js)$/.test(file) || file.endsWith('.test.ts') || file.endsWith('.test.tsx') || file.endsWith('schema.d.ts')) continue
      if (/localStorage|sessionStorage|document\.cookie|indexedDB|writeFileSync\([^)]*(token|session)/i.test(readFileSync(file, 'utf8'))) offenders.push(relative(root, file))
    }
    expect(offenders).toEqual([])
  })
})
