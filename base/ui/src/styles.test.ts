import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The base styles work in both reading directions: they are written with logical properties (start and end), never
// with left and right. What is truly physical goes in this list, with its reason.
const ALLOWED: Record<string, string> = {
  'ui/src/styles.css: pre { text-align: left': 'el código se lee de izquierda a derecha en cualquier idioma',
}

// The stylesheets are read from disk: the tests do not load CSS.
const base = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const css = Object.fromEntries(
  ['ui/src', 'field-types', 'example'].flatMap((folder) =>
    (readdirSync(`${base}/${folder}`, { recursive: true }) as string[]).filter((f) => f.endsWith('.css') && !f.includes('node_modules')).map((f) => [`${folder}/${f}`, readFileSync(`${base}/${folder}/${f}`, 'utf8')]),
  ),
)
const code = import.meta.glob<string>(['./**/*.tsx', '../../field-types/**/*.tsx', '!./**/*.test.tsx', '!../../field-types/**/*.test.tsx'], { eager: true, query: '?raw', import: 'default' })

const PHYSICAL = /^(?:(?:margin|padding|border)-(?:left|right)(?:-\w+)*|left|right|border-(?:top|bottom)-(?:left|right)-radius|scroll-(?:margin|padding)-(?:left|right))$/
const SIDED_VALUE: Record<string, RegExp> = { 'text-align': /\b(left|right)\b/, float: /\b(left|right)\b/, clear: /\b(left|right)\b/ }
const SHORTHANDS = /^(margin|padding|inset|border-width|border-color|border-style)$/

/** The declarations of a stylesheet with a physical side: `selector { property: value`. */
export function physicalDeclarations(source: string): string[] {
  const out: string[] = []
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const [, selector, body] of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const declaration of body!.split(';')) {
      const at = declaration.indexOf(':')
      if (at < 0) continue
      const property = declaration.slice(0, at).trim()
      const value = declaration.slice(at + 1).replace('!important', '').trim()
      const sides = value.split(/\s+(?![^(]*\))/)
      const lopsided = SHORTHANDS.test(property) && sides.length === 4 && sides[1] !== sides[3]
      const radius = property === 'border-radius' && sides.length > 1
      if (PHYSICAL.test(property) || SIDED_VALUE[property]?.test(value) || lopsided || radius) out.push(`${selector!.trim().replace(/\s+/g, ' ')} { ${property}: ${value}`)
    }
  }
  return out
}

describe('styles in both reading directions', () => {
  it('no base stylesheet uses left or right, except what is allowed', () => {
    const found = Object.entries(css).flatMap(([path, source]) => physicalDeclarations(source).map((d) => `${path}: ${d}`))
    expect(Object.keys(css)).toContain('ui/src/styles.css')
    expect(found.sort()).toEqual(Object.keys(ALLOWED).sort())
  })

  it('no component puts them in its style', () => {
    const BAD = /\b(?:margin|padding|border)(?:Left|Right)\w*\s*:|\btextAlign\s*:\s*['"](?:left|right)|\bfloat\s*:\s*['"](?:left|right)|style=\{\{[^}]*\b(?:left|right)\s*:/
    expect(Object.keys(code).length).toBeGreaterThan(20)
    expect(Object.entries(code).filter(([, source]) => BAD.test(source)).map(([path]) => path)).toEqual([])
  })

  it('a cell that wraps breaks by words: with `anywhere` a narrow table leaves it one letter wide', () => {
    const rules = [...css['ui/src/styles.css']!.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => /\btd\.wrap\b/.test(selector!))
    expect(rules.length).toBeGreaterThan(0)
    expect(rules.map(([, , body]) => body).join(';')).not.toMatch(/overflow-wrap:\s*anywhere|word-break/)
  })

  it('stacked, the layout blocks leave no gaps: their height is a cap and an empty one takes no space', () => {
    const narrow = /@container \(max-width: 719\.98px\) \{([\s\S]*?)\n\}/.exec(css['ui/src/styles.css']!)![1]!
    const fixed = /\.fixed-height \{([^}]*)\}/.exec(narrow)![1]!
    expect(fixed).toMatch(/contain: none/)
    expect(fixed).toMatch(/(^|[\s;])block-size: auto/)
    expect(fixed).toMatch(/max-block-size: var\(--height\)/)
    expect(narrow).toMatch(/\.layout-cell:empty \{ display: none; \}/)
  })

  it('the check finds what it looks for', () => {
    expect(physicalDeclarations('a { margin-left: 1px; padding: 0 1px 2px 3px; text-align: right; float: left; left: 0 } @media (x) { b { border-right: 1px solid } }')).toHaveLength(6)
    expect(physicalDeclarations('a { margin-inline-start: 1px; padding: 0 1px 2px 1px; text-align: start; margin: 0 auto }')).toEqual([])
  })
})

// The base's list controls that are shorter than a control on purpose (column headers, the link that opens a row, the
// row and filter toggles) declare it with `--villapps-compact: 1`, so the check of the base's measures does not flag
// them; the property does not inherit, so only the control itself is compact.
describe('compact base controls', () => {
  const styles = css['ui/src/styles.css']!.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body! }))
  const declares = (selector: string) =>
    rules.some((r) => r.selector.split(',').map((s) => s.trim()).includes(selector) && /--villapps-compact:\s*1\b/.test(r.body))

  it('the base list carries the declaration on its header, row and toggle buttons', () => {
    for (const selector of ['button.sort', 'button.row-open', '.tree-toggle', '.near-this', '.chip-remove', '.group-toggle']) {
      expect(declares(selector), selector).toBe(true)
    }
  })

  it('the chart legend toggles are compact where they are shorter, and stop being so where they take the full height', () => {
    expect(declares('.chart-legend-toggle')).toBe(true)
    // The narrow-screen block that gives them --control-height, up to the next at-rule.
    const full = styles.search(/\.chart-legend-toggle\s*\{\s*min-height:\s*var\(--control-height\)/)
    expect(full).toBeGreaterThan(-1)
    const start = styles.lastIndexOf('@media', full)
    expect(styles.slice(start, full)).toMatch(/^@media \(max-width: 760px\)/)
    const block = styles.slice(start, styles.indexOf('@', start + 1))
    expect(block).toMatch(/\.chart-legend-toggle\s*\{\s*--villapps-compact:\s*initial;?\s*\}/)
  })

  it('the property does not inherit', () => {
    expect(styles).toMatch(/@property --villapps-compact\s*\{[^}]*inherits:\s*false/)
  })
})
