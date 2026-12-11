// The loose-measure check of `npm run check`: in an app's CSS (`app/**/*.css`) and in the `style={{…}}` of its views
// (`app/**/*.tsx`), the spacing (padding, margin, gap, inset and top/right/bottom/left), font size, height and radius
// must come from the base's names (`var(--space-3)`, `var(--text-body)`, `var(--control-height)`, `var(--radius)`…), `0`,
// percentages, viewport units (not for font size), `auto`, keywords or unitless values. Widths, grid tracks, edges of 1 to 3px, shadows and
// the breakpoints of `@media` are left free. A line that needs a measure of its own says so, with its reason, on that
// same line: `/* own-measure: <reason> */` in CSS, `// own-measure: <reason>` in a view; without a reason it does not count.
// The functions read the text they are given and touch no disk. The view reader loads the `typescript` package (a dev
// dependency of the template, the one `check.mjs` already uses) the first time it is called.

import { createRequire } from 'node:module'

/** The base's measure names and their size in px (1rem = 16px), to suggest the nearest one. Mirrors `base/ui/src/styles.css`. */
export const MEASURE_NAMES = {
  space: { '--space-1': 2, '--space-2': 4, '--space-3': 8, '--space-4': 12, '--space-5': 16, '--space-6': 24 },
  text: { '--text-small': 13, '--text-body': 15, '--text-strong': 14, '--text-title': 18, '--text-display': 28 },
  height: { '--control-height': 32 },
  radius: { '--radius': 2 },
  row: { '--row-pad': 6 },
}

const BASE_NAMES = new Set(Object.values(MEASURE_NAMES).flatMap((group) => Object.keys(group)))

// Units that are a size and therefore loose, with their size in px (null when it depends on the font or the context).
const LENGTH_UNITS = {
  px: 1, rem: 16, em: 16, pt: 96 / 72, pc: 16, cm: 96 / 2.54, mm: 96 / 25.4, in: 96, q: 96 / 101.6,
  ch: null, ex: null, ic: null, lh: null, rlh: null, cap: null, rcap: null, rex: null, rch: null, ric: null,
}

// Viewport units: free for spacing, position and height, loose for a font size.
const VIEWPORT_UNITS = new Set(['vw', 'vh', 'vi', 'vb', 'vmin', 'vmax', 'svw', 'svh', 'svi', 'svb', 'svmin', 'svmax', 'lvw', 'lvh', 'lvi', 'lvb', 'lvmin', 'lvmax', 'dvw', 'dvh', 'dvi', 'dvb', 'dvmin', 'dvmax'])

const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i
const OWN_MEASURE = /own-measure:\s*(?!\*\/)\S/

/** Is this property (kebab-case) one of the checked ones? */
function isCheckedProperty(name) {
  return (
    /^(padding|margin|inset)(-[a-z]+)*$/.test(name) ||
    /^border(-[a-z]+)*-radius$/.test(name) ||
    /^(min-|max-)?(height|block-size)$/.test(name) ||
    ['top', 'right', 'bottom', 'left', 'gap', 'row-gap', 'column-gap', 'grid-gap', 'font-size', 'font'].includes(name)
  )
}

const kebab = (name) => name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())

// ---- Values -------------------------------------------------------------------------------------------------------

// A value that is not a size at all, or one that is allowed: returns null. A loose one: `{ px }` (px null if unknown).
function looseAtom(raw, ctx) {
  const m = NUMBER.exec(raw)
  if (!m) return null
  const number = parseFloat(m[1])
  const unit = m[2].toLowerCase()
  if (number === 0 || unit === '' || unit === '%') return null
  if (!(unit in LENGTH_UNITS)) return ctx.font && VIEWPORT_UNITS.has(unit) ? { px: null } : null // other units are not a length
  if (ctx.small && unit === 'px' && Math.abs(number) >= 1 && Math.abs(number) <= 3) return null // edge compensation
  const factor = LENGTH_UNITS[unit]
  return { px: factor === null ? null : number * factor }
}

// Does the text of a function mention a base measure name? Only then 1 to 3px next to it counts as edge compensation.
function mentionsBase(text) {
  for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) if (BASE_NAMES.has(m[1])) return true
  return false
}

// The end (exclusive) of the group that opens with `(` at `open`, skipping strings.
function closing(text, open) {
  let depth = 0
  let quote = null
  for (let i = open; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(') depth++
    else if (ch === ')' && --depth === 0) return i + 1
  }
  return text.length
}

// The first loose part of the inside of a function (`calc()`, `min()`, `clamp()`, `env()`…): atoms, nested functions, groups.
function looseInMath(inner, ctx) {
  let i = 0
  while (i < inner.length) {
    const ch = inner[i]
    if (/[\s,*/]/.test(ch)) { i++; continue }
    if (ch === '(') {
      const end = closing(inner, i)
      const found = looseInMath(inner.slice(i + 1, end - 1), ctx)
      if (found) return found
      i = end
      continue
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1
      while (j < inner.length && inner[j] !== ch) j += inner[j] === '\\' ? 2 : 1
      i = j + 1
      continue
    }
    let j = i
    while (j < inner.length && !/[\s,*/()]/.test(inner[j])) j++
    if (inner[j] === '(') j = closing(inner, j)
    const token = inner.slice(i, j)
    i = j
    if (token === '+' || token === '-') continue
    const found = looseToken(token, ctx)
    if (found) return found
  }
  return null
}

// Is this one token (no top-level spaces) loose? `{ px }` or null.
function looseToken(token, ctx) {
  const fn = /^([a-zA-Z-]+)\(([\s\S]*)\)$/.exec(token)
  if (!fn) return looseAtom(token, ctx)
  if (fn[1].toLowerCase() === 'var') {
    const name = fn[2].split(',')[0].trim()
    return BASE_NAMES.has(name) ? null : { px: null }
  }
  return looseInMath(fn[2], { ...ctx, small: ctx.small || mentionsBase(fn[2]) })
}

// The top-level tokens of a value, with where each starts, what separated it from the previous one, and in order.
function topTokens(value) {
  const tokens = []
  let i = 0
  let separator = ''
  while (i < value.length) {
    const ch = value[i]
    if (/\s/.test(ch)) { i++; continue }
    if (ch === ',' || ch === '/') { separator = ch; i++; continue }
    if (ch === '!') break // !important
    let j = i
    while (j < value.length && !/[\s,/!]/.test(value[j])) {
      if (value[j] === '(') j = closing(value, j)
      else if (value[j] === '"' || value[j] === "'") {
        const quote = value[j]
        j++
        while (j < value.length && value[j] !== quote) j += value[j] === '\\' ? 2 : 1
        j++
      } else j++
    }
    tokens.push({ raw: value.slice(i, j), index: i, separator })
    separator = ''
    i = j
  }
  return tokens
}

/** The loose values of `property: value`: `[{ raw, index, px }]`, `index` being where in `value` it starts. */
function looseValues(property, value) {
  const tokens = topTokens(value)
  const ctx = { font: property === 'font' || property === 'font-size', small: false }
  if (property === 'font') {
    // Only the size of the shorthand: the first length, not what follows a `/` (line height) or a `,` (families).
    for (const token of tokens) {
      if (token.separator === '/') continue
      if (token.separator === ',') break
      if (/^["']/.test(token.raw)) continue
      const isVar = /^var\(/i.test(token.raw)
      if (isVar && !BASE_NAMES.has(token.raw.slice(4).split(/[,)]/)[0].trim())) continue
      if (!isVar && !/^[+-]?[\d.]/.test(token.raw) && !/^[a-zA-Z-]+\(/.test(token.raw)) continue
      if (NUMBER.test(token.raw) && NUMBER.exec(token.raw)[2] === '') continue // a weight
      const found = looseToken(token.raw, ctx)
      return found ? [{ raw: token.raw, index: token.index, px: found.px }] : []
    }
    return []
  }
  const found = []
  for (const token of tokens) {
    if (/^["']/.test(token.raw)) continue
    const loose = looseToken(token.raw, ctx)
    if (loose) found.push({ raw: token.raw, index: token.index, px: loose.px })
  }
  return found
}

// ---- Suggestion ---------------------------------------------------------------------------------------------------

function nearest(group, px) {
  let best = null
  for (const [name, size] of Object.entries(group)) {
    if (best === null || Math.abs(size - px) < Math.abs(best.size - px)) best = { name, size }
  }
  return best.name
}

function suggest(property, px) {
  if (px === null || px === undefined) return null
  const size = Math.abs(px)
  let name
  if (/radius$/.test(property)) name = '--radius'
  else if (property === 'font-size' || property === 'font') name = nearest(MEASURE_NAMES.text, size)
  else if (/(height|block-size)$/.test(property)) {
    if (Math.abs(size - 32) <= 6 || Math.abs(size - 44) <= 6) name = '--control-height'
    else if (size <= 24) name = nearest(MEASURE_NAMES.space, size)
    else return null
  } else name = nearest(MEASURE_NAMES.space, size)
  return px < 0 ? `calc(var(${name}) * -1)` : `var(${name})`
}

function finding(file, line, property, found) {
  return { file, line, property, value: found.raw, suggestion: suggest(kebab(property), found.px) }
}

// ---- CSS ----------------------------------------------------------------------------------------------------------

// The text with its comments blanked out (same length, same lines) and the lines that carry an exception with a reason.
function stripComments(text) {
  let clean = ''
  const exceptions = new Set()
  let line = 1
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"' || ch === "'") {
      let j = i + 1
      while (j < text.length && text[j] !== ch && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1
      j = Math.min(j + 1, text.length)
      clean += text.slice(i, j)
      i = j
    } else if (ch === '/' && text[i + 1] === '*') {
      let end = text.indexOf('*/', i + 2)
      end = end === -1 ? text.length : end + 2
      const comment = text.slice(i, end)
      const lines = comment.split('\n').length
      if (OWN_MEASURE.test(comment)) for (let k = 0; k < lines; k++) exceptions.add(line + k)
      clean += comment.replace(/[^\n]/g, ' ')
      line += lines - 1
      i = end
    } else {
      if (ch === '\n') line++
      clean += ch
      i++
    }
  }
  return { clean, exceptions }
}

/**
 * The loose measures of a stylesheet. `text` is the CSS, `file` the path to report. Returns one finding per loose value:
 * `{ file, line, property, value, suggestion }`, `suggestion` being the nearest name (`var(--space-3)`) or `null`.
 */
export function cssMeasureFindings(text, file) {
  const { clean, exceptions } = stripComments(text)
  const lineStarts = [0]
  for (let i = 0; i < clean.length; i++) if (clean[i] === '\n') lineStarts.push(i + 1)
  const lineAt = (offset) => {
    let low = 0
    let high = lineStarts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (lineStarts[mid] <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }

  const findings = []
  const declaration = (from, to) => {
    const segment = clean.slice(from, to)
    const colon = segment.indexOf(':')
    if (colon === -1) return
    const property = segment.slice(0, colon).trim()
    if (/^--[\w-]+$/.test(property)) {
      // A custom property is free, except one with the name of a base measure: an app does not redefine those.
      if (BASE_NAMES.has(property)) {
        const value = segment.slice(colon + 1)
        const at = value.search(/\S/)
        findings.push({ file, line: lineAt(from + colon + 1 + Math.max(at, 0)), property, value: value.replace(/!\s*important\s*$/i, '').trim(), suggestion: null })
      }
      return
    }
    if (!/^[a-zA-Z-]+$/.test(property)) return // at-rules and selectors
    const name = property.toLowerCase()
    if (!isCheckedProperty(name)) return
    for (const found of looseValues(name, segment.slice(colon + 1))) {
      const line = lineAt(from + colon + 1 + found.index)
      if (!exceptions.has(line)) findings.push(finding(file, line, property, found))
    }
  }

  let start = 0
  let depth = 0
  let quote = null
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote || ch === '\n') quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0) {
      if (ch === '{') start = i + 1 // what came before was a selector or the prelude of an at-rule
      else if (ch === ';' || ch === '}') {
        declaration(start, i)
        start = i + 1
      }
    }
  }
  declaration(start, clean.length)
  return findings
}

// ---- Views --------------------------------------------------------------------------------------------------------

/**
 * The loose measures in the styles of a view (`.tsx`) or of a module that holds styles (`.ts`): the `style={…}` attribute,
 * the `style` of `React.createElement`, a `const` object that a `style` refers to, and any object typed or cast as
 * `CSSProperties`. Same findings as `cssMeasureFindings`.
 */
export function viewMeasureFindings(text, file) {
  const ts = createRequire(import.meta.url)('typescript')
  const kind = /\.[cm]?ts$/i.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.TSX
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const findings = []

  const unwrap = (node) => {
    while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node))) node = node.expression
    return node
  }
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line
  const keyName = (name) => {
    if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text
    if (ts.isComputedPropertyName(name)) {
      const inner = unwrap(name.expression)
      if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) return inner.text
    }
    return null
  }

  // The lines that carry an exception: only inside a real comment (the scanner of the language, not a string), with a reason.
  const exceptions = new Set()
  const seenComments = new Set()
  const noteComments = (ranges) => {
    for (const range of ranges ?? []) {
      if (seenComments.has(range.pos)) continue
      seenComments.add(range.pos)
      if (!OWN_MEASURE.test(text.slice(range.pos, range.end))) continue
      const first = source.getLineAndCharacterOfPosition(range.pos).line
      const last = source.getLineAndCharacterOfPosition(range.end).line
      for (let line = first; line <= last; line++) exceptions.add(line)
    }
  }
  const collectComments = (node) => {
    const children = node.getChildren(source)
    if (children.length === 0 && node.kind !== ts.SyntaxKind.JsxText) {
      noteComments(ts.getLeadingCommentRanges(text, node.getFullStart()))
      noteComments(ts.getTrailingCommentRanges(text, node.getEnd()))
    }
    for (const child of children) collectComments(child)
  }
  collectComments(source)

  // What a value can be, statically: each branch of `a ? x : y`, both sides of `||` and `??`, the right side of `&&`.
  const leaves = (node, visit) => {
    const expression = unwrap(node)
    if (!expression) return
    if (ts.isConditionalExpression(expression)) {
      leaves(expression.whenTrue, visit)
      leaves(expression.whenFalse, visit)
    } else if (ts.isBinaryExpression(expression)) {
      const op = expression.operatorToken.kind
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
        leaves(expression.left, visit)
        leaves(expression.right, visit)
      } else if (op === ts.SyntaxKind.AmpersandAmpersandToken) leaves(expression.right, visit)
      else visit(expression)
    } else visit(expression)
  }

  const consts = new Map() // name -> the object literals that a const of that name holds
  const done = new Set()
  const push = (property, leaf, loose) => {
    const line = lineOf(leaf)
    if (exceptions.has(line)) return
    for (const found of loose) findings.push(finding(file, line + 1, property, found))
  }

  const checkLeaf = (property, leaf) => {
    const name = kebab(property)
    if (ts.isNumericLiteral(leaf) || (ts.isPrefixUnaryExpression(leaf) && ts.isNumericLiteral(leaf.operand))) {
      const raw = leaf.getText(source)
      const number = parseFloat(raw.replace(/\s/g, ''))
      if (number !== 0 && name !== 'font') push(property, leaf, [{ raw, index: 0, px: number }])
    } else if (ts.isStringLiteral(leaf) || ts.isNoSubstitutionTemplateLiteral(leaf)) push(property, leaf, looseValues(name, leaf.text))
  }

  const object = (literal) => {
    if (done.has(literal)) return
    done.add(literal)
    for (const member of literal.properties) {
      if (ts.isSpreadAssignment(member)) { styleValue(member.expression); continue }
      if (!ts.isPropertyAssignment(member)) continue // shorthand: a variable, dynamic
      const property = keyName(member.name)
      if (property === null) continue
      if (BASE_NAMES.has(property)) {
        // The base's own names are not redefined by an app.
        const value = unwrap(member.initializer)
        const raw = ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value) ? value.text : value.getText(source)
        push(property, value, [{ raw, index: 0, px: null }])
        continue
      }
      const checked = isCheckedProperty(kebab(property))
      leaves(member.initializer, (leaf) => {
        if (ts.isObjectLiteralExpression(leaf)) object(leaf)
        else if (checked) checkLeaf(property, leaf)
      })
    }
  }

  // The expression of a `style`: object literals, the names of const objects declared in this file, and one member of
  // such an object (`styles.box`, `styles['box']`), the usual way of keeping several styles together.
  const member = (holder, name) => {
    for (const literal of consts.get(holder) ?? []) {
      for (const prop of literal.properties) {
        if (ts.isPropertyAssignment(prop) && keyName(prop.name) === name) {
          const value = unwrap(prop.initializer)
          if (value && ts.isObjectLiteralExpression(value)) object(value)
        }
      }
    }
  }
  const styleValue = (node) => {
    leaves(node, (leaf) => {
      if (ts.isObjectLiteralExpression(leaf)) object(leaf)
      else if (ts.isIdentifier(leaf)) for (const literal of consts.get(leaf.text) ?? []) object(literal)
      else if (ts.isPropertyAccessExpression(leaf) && ts.isIdentifier(leaf.expression)) member(leaf.expression.text, leaf.name.text)
      else if (ts.isElementAccessExpression(leaf) && ts.isIdentifier(leaf.expression) && ts.isStringLiteralLike(leaf.argumentExpression)) member(leaf.expression.text, leaf.argumentExpression.text)
    })
  }

  const typedAsStyle = (type) => type && /CSSProperties/.test(type.getText(source))
  const tasks = []
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      const init = unwrap(node.initializer)
      if (init && ts.isObjectLiteralExpression(init) && (node.parent.flags & ts.NodeFlags.Const) !== 0) {
        const list = consts.get(node.name.text) ?? []
        list.push(init)
        consts.set(node.name.text, list)
      }
      if (typedAsStyle(node.type)) tasks.push(() => styleValue(node.initializer))
    }
    if ((ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node)) && typedAsStyle(node.type)) tasks.push(() => styleValue(node.expression))
    if (ts.isJsxAttribute(node) && node.name.getText(source) === 'style' && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
      const expression = node.initializer.expression
      tasks.push(() => styleValue(expression))
    }
    if (ts.isCallExpression(node) && /(^|\.)createElement$/.test(node.expression.getText(source))) {
      const props = unwrap(node.arguments[1])
      if (props && ts.isObjectLiteralExpression(props)) {
        for (const member of props.properties) {
          if (ts.isPropertyAssignment(member) && keyName(member.name) === 'style') tasks.push(() => styleValue(member.initializer))
          else if (ts.isShorthandPropertyAssignment(member) && member.name.text === 'style') tasks.push(() => styleValue(member.name))
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  for (const task of tasks) task()
  return findings.sort((x, y) => x.line - y.line)
}

// ---- Report -------------------------------------------------------------------------------------------------------

/** One finding in one line, in the requested language (`es` or `en`): file, line, the measure and the name it should use. */
export function describeMeasureFinding(finding, language = 'en') {
  const es = language === 'es'
  const inView = /\.[cm]?[jt]sx?$/i.test(finding.file)
  const marker = inView ? '// own-measure: <' + (es ? 'motivo' : 'reason') + '>' : '/* own-measure: <' + (es ? 'motivo' : 'reason') + '> */'
  const head = `${finding.file}:${finding.line}  ${finding.property}: ${finding.value}`
  if (BASE_NAMES.has(finding.property)) {
    return es
      ? `${head} → una app no redefine los nombres de medida de la base; usa otro nombre propio, o usa la medida de la base tal cual`
      : `${head} → an app does not redefine the base's measure names; use a name of your own, or use the base's measure as it is`
  }
  if (finding.suggestion) {
    return es
      ? `${head} → ${finding.suggestion} (o, si de verdad necesita una medida propia, escribe «${marker}» en esa línea)`
      : `${head} → ${finding.suggestion} (or, if it really needs a measure of its own, write "${marker}" on that line)`
  }
  return es
    ? `${head} → usa un nombre de medida de la base, o escribe «${marker}» en esa línea con su motivo`
    : `${head} → use a measure name from the base, or write "${marker}" on that line with its reason`
}
