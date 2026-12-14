import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Touch measures by mark: a window that says it is a phone puts `data-villapps-touch` on <html>, and the base gives the
// same measures as with a finger. Each `@media (pointer: coarse)` block must have a twin under that mark with the same
// declarations, so a coarse block added later without its twin fails here. The stylesheets are read from disk.
const here = dirname(fileURLToPath(import.meta.url))
const MARK = ':root[data-villapps-touch]'
const strip = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '')
const squash = (value: string) => value.replace(/\s+/g, ' ').trim()

interface Rule {
  prelude: string
  body: string
}

/** Rules at one nesting level: the text before each top-level `{` and what is inside it. */
function rules(text: string): Rule[] {
  const out: Rule[] = []
  let depth = 0
  let start = 0
  let open = -1
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') {
      if (depth === 0) open = i
      depth++
    } else if (text[i] === '}') {
      depth--
      if (depth === 0) {
        out.push({ prelude: squash(text.slice(start, open)), body: text.slice(open + 1, i) })
        start = i + 1
      }
    }
  }
  return out
}

/** The mark version of a selector list: `:root` becomes the marked root, any other selector goes under it. */
const twinOf = (selector: string) =>
  selector
    .split(',')
    .map((one) => one.trim())
    .map((one) => (one === ':root' ? MARK : `${MARK} ${one}`))
    .join(', ')

const declarations = (body: string) =>
  body
    .split(';')
    .map(squash)
    .filter(Boolean)
    .sort()
    .join('; ')

const files = [
  join(here, 'styles.css'),
  ...readdirSync(join(here, 'pieces'))
    .filter((name) => name.endsWith('.css'))
    .map((name) => join(here, 'pieces', name)),
]

describe('every pointer: coarse block has a twin under the touch mark', () => {
  for (const file of files) {
    const top = rules(strip(readFileSync(file, 'utf8')))
    const coarse = top.filter((r) => r.prelude === '@media (pointer: coarse)')
    for (const block of coarse) {
      for (const inner of rules(block.body)) {
        it(`${file.slice(here.length + 1)}: ${inner.prelude}`, () => {
          const twin = top.filter((r) => r.prelude === twinOf(inner.prelude) || r.prelude.endsWith(twinOf(inner.prelude)))
          expect(twin.length, `no twin for ${inner.prelude}`).toBeGreaterThan(0)
          expect(twin.map((r) => declarations(r.body)).join('; ')).toContain(declarations(inner.body))
        })
      }
    }
  }
  it('there is at least one coarse block, so the check is not empty', () => {
    const all = files.flatMap((file) => rules(strip(readFileSync(file, 'utf8'))))
    expect(all.some((r) => r.prelude === '@media (pointer: coarse)')).toBe(true)
  })
})
