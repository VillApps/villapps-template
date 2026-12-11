import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Brand } from '../../../sdk'
import { accentOf, brandVariables, contrast, GROUNDS, secondOf, textOver } from './color'

const brand = (color: string | null, second_color: string | null = null): Brand => ({ origin: 'app', company: null, color, second_color, logo: null, changed_at: null })
/** A sample of the whole color cube, with its corners. */
const SAMPLE = [0, 51, 102, 122, 153, 204, 255].flatMap((r) => [0, 51, 102, 122, 153, 204, 255].flatMap((g) => [0, 51, 102, 122, 153, 204, 255].map((b) => '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join(''))))

/** The value of a token in the light `:root` block or in the dark `:root[data-theme='dark']` one of `styles.css`. */
function tokenOf(name: string, theme: 'light' | 'dark'): string {
  const css = readFileSync('base/ui/src/styles.css', 'utf8')
  const block = theme === 'light' ? /\n:root \{([^}]*)\}/.exec(css)![1]! : /\n:root\[data-theme='dark'\] \{([^}]*)\}/.exec(css)![1]!
  return new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)![1]!.toLowerCase()
}

describe('brand colors that always stay readable', () => {
  it('contrast is the WCAG one', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
    expect(textOver('#ffe066')).toBe('#000000')
    expect(textOver('#102040')).toBe('#ffffff')
  })

  it.each(['light', 'dark'] as const)('with any color, in the %s theme: button text and links at 4.5:1, focus and series at 3:1', (theme) => {
    for (const color of SAMPLE) {
      const a = accentOf(color, null, theme)
      expect(contrast(a.accent, a.text), `${color} botón`).toBeGreaterThanOrEqual(4.5)
      for (const ground of GROUNDS[theme]) {
        expect(contrast(a.ink, ground), `${color} liga`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(a.line, ground), `${color} foco`).toBeGreaterThanOrEqual(3)
        expect(contrast(a.second, ground), `${color} segundo`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('the grounds the contrast is read against are the --surface and --bg of styles.css, in both themes', () => {
    for (const theme of ['light', 'dark'] as const) expect([tokenOf('--surface', theme), tokenOf('--bg', theme)]).toEqual([...GROUNDS[theme]])
  })

  it('in light the color is the brand one as is; in dark, lightened', () => {
    expect(accentOf('#e2001a', null, 'light').accent).toBe('#e2001a')
    expect(contrast(accentOf('#102040', null, 'dark').accent, '#11161e')).toBeGreaterThanOrEqual(3)
    expect(accentOf('#e2001a', '#00508f', 'light').second).toBe('#00508f')
    expect(secondOf('#e2001a')).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('without a color it sets no variable, and neither does one that is not a color', () => {
    expect(brandVariables(null)).toEqual({})
    expect(brandVariables(brand(null, '#00508f'))).toEqual({})
    expect(brandVariables(brand('red; background: url(x)'))).toEqual({})
  })

  it('every variable it sets is used by the stylesheet, and every one the sheet uses is set', () => {
    const css = readFileSync('base/ui/src/styles.css', 'utf8')
    const used = new Set([...css.matchAll(/var\((--brand-[\w-]+)/g)].map((m) => m[1]))
    expect([...used].sort()).toEqual(Object.keys(brandVariables(brand('#e2001a'))).sort())
  })
})
