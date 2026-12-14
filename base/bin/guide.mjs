// The reference part of the guide for AIs is generated from the schemas (`base/schemas/*.schema.json`): every atom
// kind, every property and its rule. This way the guide does not repeat by hand what the contract says and does not
// fall behind. It writes `base/guide/en/reference/*.md` and `base/guide/es/reference/*.md` (the descriptions come from
// the contract, in English; the headings go in the language of the page).
//
// It also writes the request → page map from its single source, `base/guide/map.json`: the page `<language>/map.md`
// (the index of the engine's `guide` tool) and the block of `AGENTS.md` between its two `map:` marks.
//
// Usage: npm run guide            writes the reference and the map
//        npm run guide -- --check  exits with 1 if the reference or the map are not the ones of today (writes nothing)
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from './entry.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const templateRoot = resolve(here, '..', '..')

/** The atom kinds, in the order of the reference: the schema file and where the atom's file lives. */
export const KINDS = [
  { kind: 'app', schema: 'app.schema.json' },
  { kind: 'screen', schema: 'screen.schema.json' },
  { kind: 'menu', schema: 'menu.schema.json' },
  { kind: 'query', schema: 'query.schema.json' },
  { kind: 'tool', schema: 'tool.schema.json' },
  { kind: 'field-type', schema: 'field-type.schema.json' },
  { kind: 'ai-step', schema: 'ai-step.schema.json' },
  { kind: 'function', schema: 'function.schema.json' },
  { kind: 'load', schema: 'load.schema.json' },
  { kind: 'source', schema: 'source.schema.json' },
  { kind: 'entry', schema: 'entry.schema.json' },
]

const WORDS = {
  en: {
    generated: 'Generated from `base/schemas/{file}` by `npm run guide`. Do not edit this page: edit nothing in `base/`.',
    sourceLang: '',
    file: 'File',
    properties: 'Properties',
    required: 'required',
    optional: 'optional',
    rules: 'Rules by case',
    exactlyOne: 'Exactly one of these forms:',
    when: 'When',
    otherwise: 'Otherwise',
    unless: 'Unless',
    notAllowed: 'not allowed',
    allowed: 'allowed',
    isPresent: 'is present',
    mustHave: 'must have',
    is: 'is',
    isOneOf: 'is one of',
    matches: 'is',
    definitions: 'Parts used above',
    common: 'Shared definitions (`common.schema.json`), used by every atom kind',
    commonTitle: 'Reference: shared definitions',
    kindTitle: (k) => `Reference: the ${k} atom`,
    indexTitle: 'Reference: every atom kind',
    indexIntro: 'One page per atom kind, generated from the JSON Schemas in `base/schemas/` (the same rules the engine enforces). Every atom file may start with `"$schema": "<relative path to base/schemas/<kind>.schema.json>"` so an editor can check it as you type.',
    seeCommon: 'see `reference/common`',
    below: 'below',
    oneOf: 'one of',
    text: 'text',
    number: 'number',
    integer: 'integer',
    boolean: 'true or false',
    object: 'object',
    listOf: 'list of',
    items: 'items',
    noRepeats: 'no repeats',
    chars: 'characters',
    pattern: 'pattern',
    exactly: 'exactly',
    or: 'or',
    from: 'from',
    to: 'to',
    atLeast: 'at least',
    atMost: 'at most',
    notValue: 'not',
    anyKey: 'keys',
    format: 'format',
  },
  es: {
    generated: 'Generada de `base/schemas/{file}` con `npm run guide`. No edites esta página: no edites nada en `base/`.',
    sourceLang: 'Las descripciones vienen del contrato del motor y están en inglés.',
    file: 'Archivo',
    properties: 'Propiedades',
    required: 'obligatoria',
    optional: 'opcional',
    rules: 'Reglas por caso',
    exactlyOne: 'Exactamente una de estas formas:',
    when: 'Cuando',
    otherwise: 'Si no',
    unless: 'A menos que',
    notAllowed: 'no se permite',
    allowed: 'se permite',
    isPresent: 'está presente',
    mustHave: 'debe traer',
    is: 'es',
    isOneOf: 'es uno de',
    matches: 'es',
    definitions: 'Partes usadas arriba',
    common: 'Definiciones compartidas (`common.schema.json`), que usan todas las clases de átomo',
    commonTitle: 'Referencia: definiciones compartidas',
    kindTitle: (k) => `Referencia: el átomo ${k}`,
    indexTitle: 'Referencia: todas las clases de átomo',
    indexIntro: 'Una página por clase de átomo, generada de los JSON Schema de `base/schemas/` (las mismas reglas que hace valer el motor). Cada archivo de átomo puede empezar con `"$schema": "<ruta relativa a base/schemas/<clase>.schema.json>"` para que un editor lo revise mientras escribes.',
    seeCommon: 'ver `reference/common`',
    below: 'abajo',
    oneOf: 'uno de',
    text: 'texto',
    number: 'número',
    integer: 'entero',
    boolean: 'true o false',
    object: 'objeto',
    listOf: 'lista de',
    items: 'elementos',
    noRepeats: 'sin repetidos',
    chars: 'caracteres',
    pattern: 'patrón',
    exactly: 'exactamente',
    or: 'o',
    from: 'de',
    to: 'a',
    atLeast: 'al menos',
    atMost: 'a lo más',
    notValue: 'no',
    anyKey: 'claves',
    format: 'formato',
  },
}

const code = (v) => `\`${typeof v === 'string' ? v : JSON.stringify(v)}\``

/** The name of the definition a `$ref` points to, and whether it is in the common file. */
function refName(ref) {
  const m = /^(common\.schema\.json)?#\/\$defs\/(.+)$/.exec(ref)
  if (!m) return { name: ref, common: false }
  return { name: m[2], common: Boolean(m[1]) }
}

/** A short summary of a schema: its type and its limits, in one line. */
export function summarize(schema, w, local = new Set()) {
  if (schema === true) return w.allowed
  if (schema === false) return w.notAllowed
  if (!schema || typeof schema !== 'object') return ''
  if (schema.$ref) {
    const { name, common } = refName(schema.$ref)
    return common || !local.has(name) ? `${code(name)} (${w.seeCommon})` : `${code(name)} (${w.below})`
  }
  if ('const' in schema) return `${w.exactly} ${code(schema.const)}`
  if (schema.enum) return `${w.oneOf} ${schema.enum.map(code).join(', ')}`
  // Alternatives that only say which properties are needed (`required`) summarize nothing: the schema's type counts.
  const alternatives = (schema.anyOf ?? schema.oneOf ?? []).map((s) => summarize(s, w, local))
  if (alternatives.length && (alternatives.some(Boolean) || !schema.type)) return alternatives.join(` ${w.or} `)
  if (schema.allOf && !schema.type) {
    const parts = schema.allOf.map((s) => (s.not?.enum ? `${w.notValue} ${s.not.enum.map(code).join(', ')}` : summarize(s, w, local)))
    return parts.join('; ')
  }
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : []
  const bits = []
  const named = types.map((t) => ({ string: w.text, number: w.number, integer: w.integer, boolean: w.boolean, object: w.object, array: w.listOf }[t] ?? t))
  if (types.includes('array')) {
    let s = `${w.listOf} ${summarize(schema.items ?? true, w, local)}`
    const range = rangeOf(schema.minItems, schema.maxItems, w)
    if (range) s += `, ${range} ${w.items}`
    if (schema.uniqueItems) s += `, ${w.noRepeats}`
    bits.push(s)
  } else if (types.length) bits.push(named.join(` ${w.or} `))
  if (types.includes('string') || schema.minLength !== undefined || schema.maxLength !== undefined) {
    const range = rangeOf(schema.minLength, schema.maxLength, w)
    if (range) bits.push(`${range} ${w.chars}`)
  }
  if (schema.minimum !== undefined || schema.maximum !== undefined) {
    const range = rangeOf(schema.minimum, schema.maximum, w)
    if (range) bits.push(range)
  }
  if (schema.pattern) bits.push(`${w.pattern} ${code(schema.pattern)}`)
  if (schema.format) bits.push(`${w.format} ${code(schema.format)}`)
  if (types.includes('object') && schema.propertyNames) bits.push(`${w.anyKey}: ${summarize(schema.propertyNames, w, local)}`)
  if (types.includes('object') && schema.additionalProperties && typeof schema.additionalProperties === 'object') bits.push(`→ ${summarize(schema.additionalProperties, w, local)}`)
  if (schema.minProperties) bits.push(`${w.atLeast} ${schema.minProperties}`)
  if (schema.maxProperties) bits.push(`${w.atMost} ${schema.maxProperties}`)
  if (schema.not?.enum) bits.push(`${w.notValue} ${schema.not.enum.map(code).join(', ')}`)
  return bits.join(', ')
}

function rangeOf(min, max, w) {
  if (min !== undefined && max !== undefined) return `${w.from} ${min} ${w.to} ${max}`
  if (min !== undefined) return `${w.atLeast} ${min}`
  if (max !== undefined) return `${w.atMost} ${max}`
  return ''
}

/** The condition of an `if`: "`type` is `text`"; that of a nested value, with its path ("`auth.provider` is `aws`"). */
function conditionOf(ifSchema, w, local, path = '') {
  const parts = []
  for (const [name, s] of Object.entries(ifSchema.properties ?? {})) {
    const prop = `${path}${name}`
    // `true` asks for no value: the condition is that the property is there (its `required`).
    if (s === true) parts.push(`${code(prop)} ${w.isPresent}`)
    else if ('const' in s) parts.push(`${code(prop)} ${w.is} ${code(s.const)}`)
    else if (s.properties) parts.push(conditionOf(s, w, local, `${prop}.`))
    else if (s.enum) parts.push(`${code(prop)} ${w.isOneOf} ${s.enum.map(code).join(', ')}`)
    else if (s.not?.pattern) parts.push(`${code(prop)} ${w.notValue} ${w.pattern} ${code(s.not.pattern)}`)
    else parts.push(`${code(prop)} ${w.matches} ${summarize(s, w, local)}`)
  }
  return parts.join(', ')
}

/** What a `then` (or an `else`) asks for: forbidden and required properties, and ones with another shape. */
function consequenceOf(then, w, local, indent) {
  const lines = []
  const pad = '  '.repeat(indent)
  if (then.description) lines.push(`${pad}- ${then.description}`)
  if (then.required) lines.push(`${pad}- ${w.mustHave} ${then.required.map(code).join(', ')}`)
  const props = Object.entries(then.properties ?? {})
  const forbidden = props.filter(([, s]) => s === false).map(([p]) => code(p))
  if (forbidden.length) lines.push(`${pad}- ${w.notAllowed}: ${forbidden.join(', ')}`)
  const shaped = props.filter(([, s]) => s !== false && s !== true)
  for (const [p, s] of shaped) lines.push(`${pad}- ${code(p)}: ${summarize(s, w, local)}`)
  if (then.if && then.then) {
    lines.push(`${pad}- ${w.when} ${conditionOf(then.if, w, local)}:`)
    lines.push(...consequenceOf(then.then, w, local, indent + 1))
  }
  return lines
}

/** The conditional rules of an object (`allOf` with `if`/`then`, `if`/`then`/`else` and `oneOf` of shapes). */
function rulesOf(schema, w, local) {
  const lines = []
  const conditionals = [...(schema.if ? [schema] : []), ...(schema.allOf ?? []).filter((s) => s.if)]
  for (const c of conditionals) {
    const then = consequenceOf(c.then ?? {}, w, local, 1)
    if (then.length === 0 && c.else) {
      lines.push(`- ${w.unless} ${conditionOf(c.if, w, local)}:`, ...consequenceOf(c.else, w, local, 1))
      continue
    }
    lines.push(`- ${w.when} ${conditionOf(c.if, w, local)}:`, ...then)
    if (c.else) {
      lines.push(`- ${w.otherwise}:`)
      lines.push(...consequenceOf(c.else, w, local, 1))
    }
  }
  if (schema.oneOf && schema.oneOf.every((alt) => alt.required)) {
    lines.push(`- ${w.exactlyOne} ${schema.oneOf.map((alt) => alt.required.map(code).join(' + ')).join(` ${w.or} `)}`)
  }
  return lines
}

/** The properties of an object, one per line, and under each the ones of the object it brings inline, with their rules. */
function propertyLines(schema, w, local) {
  const required = new Set(schema.required ?? [])
  const lines = []
  for (const [name, s] of Object.entries(schema.properties ?? {})) {
    const summary = summarize(s, w, local)
    const description = s && typeof s === 'object' && s.description ? ` ${s.description}` : ''
    lines.push(`- ${code(name)} (${required.has(name) ? w.required : w.optional}): ${summary}.${description}`)
    const inner = s?.properties ? s : s?.items?.properties ? s.items : null
    if (inner && !inner.$ref) {
      if (inner !== s && inner.description) lines.push(`  ${inner.description}`)
      lines.push(...[...propertyLines(inner, w, local), ...rulesOf(inner, w, local)].map((l) => `  ${l}`))
    }
  }
  return lines
}

/** An object section: its description, its properties (required or optional) and its rules by case. */
function objectSection(schema, w, local, level) {
  const out = []
  if (schema.description) out.push(schema.description, '')
  if (Object.keys(schema.properties ?? {}).length) {
    out.push(`${'#'.repeat(level)} ${w.properties}`, '')
    out.push(...propertyLines(schema, w, local), '')
  }
  const rules = rulesOf(schema, w, local)
  if (rules.length) out.push(`${'#'.repeat(level)} ${w.rules}`, '', ...rules, '')
  return out
}

/** The page of an atom kind. */
export function kindPage(kind, schema, lang) {
  const w = WORDS[lang]
  const local = new Set(Object.keys(schema.$defs ?? {}))
  const out = [`# ${w.kindTitle(kind)}`, '', w.generated.replace('{file}', `${kind}.schema.json`)]
  if (w.sourceLang) out.push(w.sourceLang)
  out.push('', `${w.file}: ${schema.title}`, '')
  out.push(...objectSection(schema, w, local, 2))
  const defs = Object.entries(schema.$defs ?? {})
  if (defs.length) {
    out.push(`## ${w.definitions}`, '')
    for (const [name, def] of defs) {
      out.push(`### ${name}`, '')
      if (def.properties || def.allOf || def.oneOf) out.push(...objectSection(def, w, local, 4))
      else {
        out.push(`${def.description ? `${def.description} ` : ''}${summarize(def, w, local)}.`, '')
        // A list of objects: what each one carries.
        if (def.items?.properties) out.push(...propertyLines(def.items, w, local).map((l) => `  ${l}`), '')
      }
    }
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
}

/** The page of the shared definitions. */
export function commonPage(schema, lang) {
  const w = WORDS[lang]
  const local = new Set()
  const out = [`# ${w.commonTitle}`, '', w.generated.replace('{file}', 'common.schema.json')]
  if (w.sourceLang) out.push(w.sourceLang)
  out.push('', `${w.common}.`, '')
  for (const [name, def] of Object.entries(schema.$defs ?? {})) {
    out.push(`## ${name}`, '')
    if (def.properties) out.push(...objectSection(def, w, local, 3))
    else {
      const summary = summarize(def, w, local)
      out.push(`${def.description ? `${def.description} ` : ''}${summary ? `(${summary})` : ''}`.trim(), '')
    }
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
}

function indexPage(lang) {
  const w = WORDS[lang]
  const lines = [`# ${w.indexTitle}`, '', w.generated.replace('{file}', '*.schema.json'), '', w.indexIntro, '']
  for (const { kind } of KINDS) lines.push(`- \`reference/${kind}\``)
  lines.push('- `reference/common`', '')
  return lines.join('\n')
}

/** All the pages of the reference: `{ "<language>/reference/<name>.md": text }`. */
export function buildReference(root = templateRoot) {
  const schemas = join(root, 'base', 'schemas')
  const read = (file) => JSON.parse(readFileSync(join(schemas, file), 'utf8'))
  const pages = {}
  for (const lang of Object.keys(WORDS)) {
    pages[`${lang}/reference/index.md`] = indexPage(lang)
    for (const { kind, schema } of KINDS) pages[`${lang}/reference/${kind}.md`] = kindPage(kind, read(schema), lang)
    pages[`${lang}/reference/common.md`] = commonPage(read('common.schema.json'), lang)
  }
  return pages
}

/** Which pages of the reference are not current: different, missing or extra. */
export function staleReference(root = templateRoot) {
  const wanted = buildReference(root)
  const stale = []
  for (const [path, text] of Object.entries(wanted)) {
    let have = null
    try {
      have = readFileSync(join(root, 'base', 'guide', path), 'utf8')
    } catch {
      /* missing */
    }
    if (have !== text) stale.push(path)
  }
  for (const lang of Object.keys(WORDS)) {
    let names = []
    try {
      names = readdirSync(join(root, 'base', 'guide', lang, 'reference'))
    } catch {
      /* no folder */
    }
    for (const name of names) if (!(`${lang}/reference/${name}` in wanted)) stale.push(`${lang}/reference/${name}`)
  }
  return stale
}

export function writeReference(root = templateRoot) {
  const pages = buildReference(root)
  for (const lang of Object.keys(WORDS)) rmSync(join(root, 'base', 'guide', lang, 'reference'), { recursive: true, force: true })
  for (const [path, text] of Object.entries(pages)) {
    const full = join(root, 'base', 'guide', path)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text)
  }
  return Object.keys(pages).length
}

/** The most a map page, and `AGENTS.md` as a whole, may weigh: they are read at the start of every conversation. */
export const MAP_MAX_BYTES = 8192

export const MAP_START = '<!-- map:start (generated by `npm run guide` from base/guide/map.json; do not edit between these marks) -->'
export const MAP_END = '<!-- map:end -->'

const MAP_WORDS = {
  en: {
    title: 'Request → page map',
    intro: (lang) => [
      `Find what the person asks below and read the page on its row. In the folder a page is \`base/guide/${lang}/<page>.md\`; with the engine's \`guide\` tool it is the topic \`${lang}/<page>\`.`,
      'Every conversation starts with `pick-up`, whatever the request.',
    ],
    asks: 'The person asks…',
    page: 'Page',
    agentsLine: 'The Spanish pages have the same names under `base/guide/es/`.',
  },
  es: {
    title: 'Mapa de petición a página',
    intro: (lang) => [
      `Busca abajo lo que la persona pide y lee la página de su fila. En la carpeta una página es \`base/guide/${lang}/<página>.md\`; con la herramienta \`guide\` del motor es el tema \`${lang}/<página>\`.`,
      'Toda conversación empieza con `pick-up`, sea cual sea la petición.',
    ],
    asks: 'La persona pide…',
    page: 'Página',
  },
}

/** The rows of the map, from its single source. */
export function readMap(root = templateRoot) {
  return JSON.parse(readFileSync(join(root, 'base', 'guide', 'map.json'), 'utf8'))
}

/** The page `<language>/map.md`: how a page is reached and the table of requests. */
export function mapPage(rows, lang) {
  const w = MAP_WORDS[lang]
  const lines = [`# ${w.title}`, '', ...w.intro(lang), '', `| ${w.asks} | ${w.page} |`, '|---|---|']
  for (const row of rows) lines.push(`| ${row[lang]} | \`${row.page}\` |`)
  return `${lines.join('\n')}\n`
}

/** The block of `AGENTS.md`: the English table with each page as its path, between its two marks. */
export function agentsBlock(rows) {
  const w = MAP_WORDS.en
  const lines = [MAP_START, `| ${w.asks} | ${w.page} |`, '|---|---|']
  for (const row of rows) lines.push(`| ${row.en} | \`base/guide/en/${row.page}.md\` |`)
  lines.push('', w.agentsLine, MAP_END)
  return lines.join('\n')
}

/** `AGENTS.md` with the block between its marks replaced by the one of today. */
export function agentsWith(text, rows) {
  const from = text.indexOf(MAP_START.slice(0, MAP_START.indexOf(' (')))
  const to = text.indexOf(MAP_END)
  if (from === -1 || to === -1 || to < from) throw new Error('AGENTS.md has no `map:start` and `map:end` marks')
  return text.slice(0, from) + agentsBlock(rows) + text.slice(to + MAP_END.length)
}

/** What the map writes: `{ "<path from the root>": text }`. */
export function buildMap(root = templateRoot) {
  const rows = readMap(root)
  const pages = {}
  for (const lang of Object.keys(MAP_WORDS)) pages[`base/guide/${lang}/map.md`] = mapPage(rows, lang)
  pages['AGENTS.md'] = agentsWith(readFileSync(join(root, 'AGENTS.md'), 'utf8'), rows)
  return pages
}

/** Which files of the map are not current: different or missing. */
export function staleMap(root = templateRoot) {
  const stale = []
  for (const [path, text] of Object.entries(buildMap(root))) {
    let have = null
    try {
      have = readFileSync(join(root, path), 'utf8')
    } catch {
      /* missing */
    }
    if (have !== text) stale.push(path)
  }
  return stale
}

export function writeMap(root = templateRoot) {
  const pages = buildMap(root)
  for (const [path, text] of Object.entries(pages)) writeFileSync(join(root, path), text)
  return Object.keys(pages).length
}

export function main(argv = process.argv.slice(2), root = templateRoot) {
  if (argv.includes('--check')) {
    const stale = [...staleReference(root).map((p) => `base/guide/${p}`), ...staleMap(root)]
    if (stale.length === 0) {
      console.log('La referencia y el mapa de la guía están al día / The guide reference and map are up to date.')
      return 0
    }
    console.log('La referencia o el mapa de la guía no son los de hoy; corre `npm run guide` / The guide reference or map is stale; run `npm run guide`:')
    for (const p of stale) console.log(`  ${p}`)
    return 1
  }
  const n = writeReference(root)
  const m = writeMap(root)
  console.log(`base/guide: ${n} páginas de referencia / reference pages, ${m} archivos del mapa / map files.`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main())
