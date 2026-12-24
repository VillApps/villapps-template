import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { contrast, GROUNDS } from './brand/color'
import { cssMeasureFindings, MEASURE_NAMES } from '../../bin/measures.mjs'

// The look of the window: the same tokens, letters and edges as the VillApps website and the engine's screens. The
// stylesheets are read from disk, as `styles.test.ts` does: the tests do not load CSS.
const here = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(join(here, path), 'utf8')
const strip = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '')
const squash = (value: string) => value.replace(/\s+/g, ' ').trim()

interface Rule {
  prelude: string
  body: string
}

/** The rules of a stylesheet at its top level, with `@media` blocks as rules whose body is read again with `rules`. */
function rules(source: string): Rule[] {
  const out: Rule[] = []
  const text = strip(source)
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

/** Every plain rule, also inside `@media` and `@container`, with the at-rule it is in (or '') . */
function flat(source: string, within = ''): Array<Rule & { within: string }> {
  return rules(source).flatMap((rule) => (rule.prelude.startsWith('@media') || rule.prelude.startsWith('@container') ? flat(rule.body, rule.prelude) : [{ ...rule, within }]))
}

const declared = (body: string, name: string) => {
  const found = new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+)`).exec(body)
  return found ? squash(found[1]!) : undefined
}

const styles = read('styles.css')
const fixture = read('look.fixture.css')
const sheets = { 'styles.css': styles, 'map/map.css': read('map/map.css'), 'keeping/keeping.css': read('keeping/keeping.css') }

const light = rules(styles).find((r) => r.prelude === ':root')!.body
const darkByPreference = rules(rules(styles).find((r) => r.prelude === '@media (prefers-color-scheme: dark)')!.body).find((r) => r.prelude === ":root:not([data-theme='light'])")!.body
const darkForced = rules(styles).find((r) => r.prelude === ":root[data-theme='dark']")!.body
const siteLight = rules(fixture).find((r) => r.prelude === ':root')!.body
const siteDark = rules(rules(fixture).find((r) => r.prelude.startsWith('@media (prefers-color-scheme: dark)'))!.body)[0]!.body

const COLORS = ['--bg', '--surface', '--elev', '--line', '--ink', '--ink2', '--ink3', '--sobre', '--som', '--tint', '--ok', '--bad']
const FACES = ['--sans', '--cond', '--codigo']

describe('the tokens are the website ones', () => {
  it('the 15 tokens of the light theme equal the website ones', () => {
    for (const name of [...COLORS, ...FACES]) {
      expect(declared(siteLight, name), `the fixture has ${name}`).toBeDefined()
      expect(declared(light, name), name).toBe(declared(siteLight, name))
    }
  })

  it.each([
    ['by the system preference', darkByPreference],
    ["with data-theme='dark'", darkForced],
  ])('the 12 colors of the dark theme equal the website ones, %s', (_, block) => {
    for (const name of COLORS) {
      expect(declared(siteDark, name), `the fixture has ${name}`).toBeDefined()
      expect(declared(block, name), name).toBe(declared(siteDark, name))
    }
  })
})

describe('the letters come with the app', () => {
  const fonts = read('fonts.css')
  const folder = join(here, 'fonts')

  it('fonts.css asks for 12 faces and each one is in the fonts folder', () => {
    const files = [...strip(fonts).matchAll(/url\(\.\/fonts\/([^)]+)\)/g)].map((m) => m[1]!)
    expect(files).toHaveLength(12)
    for (const file of files) expect(existsSync(join(folder, file)) && statSync(join(folder, file)).size > 0, file).toBe(true)
  })

  it('the three license texts are there and not empty', () => {
    const texts = readdirSync(folder).filter((f) => f.startsWith('OFL-') && f.endsWith('.txt'))
    expect(texts).toHaveLength(3)
    for (const text of texts) expect(statSync(join(folder, text)).size, text).toBeGreaterThan(0)
  })

  it('no stylesheet of the base points outside the app', () => {
    const all = (readdirSync(join(here, '..', '..'), { recursive: true }) as string[]).filter((f) => f.endsWith('.css') && !f.includes('node_modules') && !f.endsWith('look.fixture.css'))
    expect(all).toContain(join('ui', 'src', 'fonts.css'))
    for (const file of all) {
      const source = strip(readFileSync(join(here, '..', '..', file), 'utf8'))
      expect([...source.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((m) => m[1]!).filter((url) => /^(https?:)?\/\//i.test(url)), file).toEqual([])
      expect(source, file).not.toMatch(/@import\s+(url\()?\s*['"]?(https?:)?\/\//i)
    }
  })

  it('the window imports the faces and the page embedded in a phone does not', () => {
    expect(read('main.tsx')).toMatch(/import\s+['"]\.\/fonts\.css['"]/)
    expect(read('embed.tsx')).not.toMatch(/fonts\.css/)
  })
})

describe('colors and edges', () => {
  // What is allowed to carry a written color outside the token blocks, with its reason.
  const COLOR_ALLOWED: Record<string, string> = {
    '.capture-preview': 'a camera preview sits over black, in any theme',
    '.image-viewer': 'a photo viewer is a black backdrop with white text, in any theme',
  }
  // The token blocks and the print blocks (paper is white and the print block sets its own light tokens) are not read.
  const TOKEN_BLOCKS = new Set([':root', ":root[data-theme='light']", ":root[data-theme='dark']", ":root:not([data-theme='light'])"])
  const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g

  it('no color is written by hand outside the tokens, except the allowed list', () => {
    const found: string[] = []
    for (const [file, source] of Object.entries(sheets)) {
      for (const rule of flat(source)) {
        if (rule.within === '@media print' || TOKEN_BLOCKS.has(rule.prelude)) continue
        if (rule.prelude in COLOR_ALLOWED) continue
        for (const match of rule.body.matchAll(LITERAL)) found.push(`${file}: ${rule.prelude} { … ${match[0]}`)
      }
    }
    expect(found).toEqual([])
  })

  it('every entry of the allowed list is still needed', () => {
    const used = new Set(Object.values(sheets).flatMap((source) => flat(source).filter((r) => r.within !== '@media print' && new RegExp(LITERAL.source).test(r.body)).map((r) => r.prelude)))
    for (const selector of Object.keys(COLOR_ALLOWED)) expect(used.has(selector), selector).toBe(true)
  })

  it('every radius is 2px (the token), 0 or a true circle: none from 3px to 998px, no pills', () => {
    const found: string[] = []
    for (const [file, source] of Object.entries(sheets)) {
      for (const [, value] of strip(source).matchAll(/border-radius:\s*([^;}]+)/g)) {
        for (const part of value!.split(/[\s/]+/)) {
          const px = /^(\d+(?:\.\d+)?)px$/.exec(part)
          if (px && Number(px[1]) >= 3) found.push(`${file}: ${value!.trim()}`)
          if (/^\d+(\.\d+)?(rem|em)$/.test(part) && Number(part.replace(/[a-z]+$/, '')) > 0.1875) found.push(`${file}: ${value!.trim()}`)
        }
      }
    }
    expect(found).toEqual([])
    expect(light).toMatch(/--radius:\s*2px/)
  })
})

describe('charts without a brand color', () => {
  it('the first two series are ink and grey, not colors, in both themes', () => {
    expect(declared(light, '--chart-1')).toBe('var(--brand-line-light, var(--ink))')
    expect(declared(light, '--chart-2')).toBe('var(--brand-second-light, #8a8a8a)')
    for (const dark of [darkByPreference, darkForced]) {
      expect(declared(dark, '--chart-1')).toBe('var(--brand-line-dark, var(--ink))')
      expect(declared(dark, '--chart-2')).toBe('var(--brand-second-dark, #8a8a8a)')
    }
  })

  it('the grey of the second series is seen at 3:1 over every ground', () => {
    for (const ground of [...GROUNDS.light, ...GROUNDS.dark]) expect(contrast('#8a8a8a', ground), ground).toBeGreaterThanOrEqual(3)
  })
})

describe('what the own views use follows both themes', () => {
  it('the old names are declared in the light block and point to tokens, so they follow both themes', () => {
    // --bg and --surface are themselves the website tokens: they have a value in each theme.
    for (const block of [light, darkByPreference, darkForced]) for (const name of ['--bg', '--surface']) expect(declared(block, name), name).toMatch(/^#[0-9a-f]{6}$/)
    for (const name of ['--text', '--muted', '--border', '--accent', '--danger', '--ok-bg', '--warn-bg', '--error-bg']) {
      const value = declared(light, name)
      expect(value, name).toBeDefined()
      expect(value, name).toMatch(/^(var\(--[\w-]+(, .+)?\)|color-mix\(.*var\(--[\w-]+\).*\))$/)
    }
  })

  it('the old names that depend on the brand are declared in the light theme and in both dark blocks', () => {
    for (const block of [light, darkByPreference, darkForced]) {
      for (const name of ['--accent', '--accent-ink', '--accent-line', '--accent-text', '--focus']) expect(declared(block, name), name).toMatch(/^var\(--brand-[\w-]+, var\(--(ink|sobre)\)\)$/)
    }
  })
})

describe('the window is dressed as the engine screens', () => {
  const all = flat(styles)
  const body = (selector: string) => all.filter((r) => r.within === '' && r.prelude.split(',').map(squash).includes(selector)).map((r) => r.body).join(';')

  it('the chosen menu item is a solid fill with the brand color or ink', () => {
    expect(body(".sidebar a[aria-current='page']")).toMatch(/background:\s*var\(--accent\)/)
    expect(body(".sidebar a[aria-current='page']")).toMatch(/color:\s*var\(--accent-text\)/)
  })

  it('the menu stays in view while the screen scrolls, and goes back into the page on a narrow window', () => {
    const menu = body('.sidebar')
    expect(menu).toMatch(/position:\s*sticky/)
    expect(menu).toMatch(/top:\s*0/)
    expect(menu).toMatch(/align-self:\s*start/)
    expect(menu).toMatch(/block-size:\s*100vh/)
    expect(menu).toMatch(/overflow-y:\s*auto/)
    const narrow = all.filter((r) => /max-width:\s*760px/.test(r.within) && r.prelude === '.sidebar').map((r) => r.body).join(';')
    expect(narrow).toMatch(/position:\s*static/)
    expect(narrow).toMatch(/block-size:\s*auto/)
    expect(narrow).toMatch(/overflow-y:\s*visible/)
  })

  it('the foot of the menu sticks to the bottom, apart by a line, and in the narrow layout it is the last of the stacked menu', () => {
    expect(body('.sidebar')).toMatch(/display:\s*flex/)
    expect(body('.sidebar')).toMatch(/flex-direction:\s*column/)
    const foot = body('.sidebar .sidebar-foot')
    expect(foot).toMatch(/margin-top:\s*auto/)
    expect(foot).toMatch(/border-top:\s*1px solid var\(--line\)/)
    // On a narrow window the menu is a block-sized column: `margin-top: auto` is 0 and the foot follows the rest, last.
    const narrow = all.filter((r) => /max-width:\s*760px/.test(r.within) && r.prelude === '.sidebar').map((r) => r.body).join(';')
    expect(narrow).toMatch(/block-size:\s*auto/)
    expect(narrow).not.toMatch(/order:/)
  })

  it('on the menu reduced to icons, the notice of a screen that did not open floats beside the bar, not inside it', () => {
    const rule = all.filter((r) => /min-width:\s*761px/.test(r.within) && r.prelude === '.menu-collapsed .sidebar .panel-failure').map((r) => r.body).join(';')
    expect(rule).toMatch(/position:\s*fixed/)
    expect(rule).toMatch(/inset-inline-start:\s*var\(--rail\)/)
    expect(rule).toMatch(/max-inline-size:/)
  })

  it('the main button takes the accent, the screen title has its 3px ink rule and the edges are straight', () => {
    expect(body('button.primary')).toMatch(/background:\s*var\(--accent\)/)
    expect(body('.screen-header')).toMatch(/border-block-end:\s*3px solid var\(--ink\)/)
    expect(body('button')).toMatch(/border-radius:\s*var\(--radius\)/)
  })

  it('touch 44, computer compact: a button is --control-height tall by its padding, not by a min-height: one an app styles with its own padding keeps its size', () => {
    expect(body('button')).toMatch(/padding:\s*calc\(\(var\(--control-height\) - 2px - 1\.5 \* var\(--text-strong\)\) \/ 2\) var\(--space-5\)/)
    expect(declared(body(':root'), '--control-height')).toBe('2rem')
    const coarse = all.find((r) => r.within === '@media (pointer: coarse)' && r.prelude === ':root')!.body
    expect(declared(coarse, '--control-height')).toBe('2.75rem')
    expect(body('button')).not.toMatch(/min-height/)
    expect(body('body')).toMatch(/line-height:\s*1\.5\b/)
  })

  it('tables, panels, cards and indicators are sheets with a shadow', () => {
    for (const selector of ['.table-wrap', '.panel', '.indicator', '.chart-card', '.report-filters', '.load-card', '.ai-call', '.home-access', '.dialog', '.layout-bar']) {
      expect(body(selector), selector).toMatch(/box-shadow:\s*var\(--sheet-shadow\)/)
      expect(body(selector), selector).toMatch(/border:\s*none/)
    }
    expect(body('.export-choices')).toMatch(/box-shadow:\s*var\(--sheet-shadow\)/)
  })

  it('the controls have the ink3 edge', () => {
    expect(body('.control')).not.toBe('')
    expect(all.find((r) => r.within === '' && r.prelude.startsWith('.control, select'))!.body).toMatch(/border:\s*1px solid var\(--ink3\)/)
  })

  it('the page draws a list of choices (WebKit would put its own small control), with its arrow at the end in both reading directions', () => {
    const select = all.find((r) => r.within === '' && r.prelude === 'select:where(:not([multiple], [size]))')!.body
    expect(select).toMatch(/(?<!-webkit-)appearance:\s*none/)
    expect(select).toMatch(/-webkit-appearance:\s*none/)
    expect(select).toMatch(/padding-inline-end:\s*calc\(var\(--space-6\) \+ var\(--space-2\)\)\s*!important/)
    expect(select).toMatch(/background-image:\s*linear-gradient\([^;]*currentColor[^;]*!important/)
    expect(select).toMatch(/background-position:\s*calc\(100% - 15px\) 50%, calc\(100% - 10px\) 50%\s*!important/)
    expect(all.find((r) => r.within === '' && r.prelude.startsWith(":root[dir='rtl'] select:where("))!.body).toMatch(/background-position:\s*10px 50%, 15px 50%\s*!important/)
    expect(body('select:where(:disabled)')).toMatch(/opacity:\s*0\.55/)
  })

  it('in a row the controls are level: a list of choices as tall as a text field, the search of a list as tall as its buttons', () => {
    // Also inside a report filter, whose own rule for `.control` is heavier than `select.control`.
    const level = all.find((r) => r.within === '' && r.prelude === 'select.control, .report-filter select.control, .list-tools .control, .control.search')!.body
    expect(level).toMatch(/min-height:\s*var\(--control-height\)/)
    // The text field gets the same height from its padding: edge + a 1.5 line + the padding.
    expect(all.find((r) => r.within === '' && r.prelude.startsWith('.control, select'))!.body).toMatch(/padding:\s*calc\(\(var\(--control-height\) - 2px - 1\.5 \* var\(--text-body\)\) \/ 2\)/)
  })

  it('the rule of a text input is as weak as an element: a class an app gives its own field wins over it', () => {
    const prelude = all.find((r) => r.within === '' && r.prelude.startsWith('.control, select'))!.prelude
    expect(prelude).toMatch(/input:where\(:not\(/)
    expect(prelude).not.toMatch(/input:not\(/)
  })

  it('the dense controls keep their size: the 44px of the buttons is not for the pending counter or the map zoom', () => {
    expect(all.find((r) => r.within === '' && r.prelude.split(',').map(squash).includes('.pending-badge') && /min-height/.test(r.body))!.body).toMatch(/min-height:\s*0/)
    const map = flat(read('map/map.css'))
    expect(map.find((r) => r.prelude === '.map-box > .map-canvas button')!.body).toMatch(/min-height:\s*0/)
  })

  it('a pressed toggle is filled with the accent, as the chosen menu item', () => {
    for (const selector of [".list-tools button[aria-pressed='true']", ".activity-views button[aria-pressed='true']"]) {
      expect(body(selector), selector).toMatch(/background:\s*var\(--accent\)/)
      expect(body(selector), selector).toMatch(/color:\s*var\(--accent-text\)/)
    }
  })

  it('the main button keeps a readable edge with a light brand color', () => {
    expect(body('button.primary')).toMatch(/border-color:\s*var\(--accent-line\)/)
  })

  it('on paper the sheets lose the shadow and get back an edge', () => {
    const printed = all.filter((r) => r.within === '@media print' && r.prelude.split(',').map(squash).includes('.table-wrap')).map((r) => r.body).join(';')
    expect(printed).toMatch(/box-shadow:\s*none/)
    expect(printed).toMatch(/border:\s*1px solid var\(--border\)/)
  })

  it('the logo never takes the brand color', () => {
    for (const selector of ['.villapps-logo-back', '.villapps-logo-front', '.villapps-logo-letter']) expect(body(selector)).not.toMatch(/--accent|--brand/)
    expect(body('.villapps-name')).toMatch(/font-family:\s*var\(--cond\)/)
  })
})

describe('languages', () => {
  const lang = (selector: string) => flat(styles).filter((r) => r.prelude === selector).map((r) => r.body).join(';')

  it('Arabic has its stack, letters that join and a taller line', () => {
    expect(declared(lang(':lang(ar)'), '--sans')).toBe("'Sofia Sans', 'IBM Plex Sans Arabic', 'SF Arabic', 'Geeza Pro', 'Segoe UI', 'Tahoma', 'Noto Sans Arabic', Helvetica, Arial, sans-serif")
    expect(lang(':lang(ar), :lang(ar) *, :lang(ar) *::before, :lang(ar) *::after')).toMatch(/letter-spacing:\s*normal !important/)
    expect(lang(':lang(ar) :is(h1, h2, h3, h4)')).toMatch(/line-height:\s*1\.4/)
    expect(lang(':lang(ar) body')).toMatch(/line-height:\s*1\.75/)
  })

  it('Chinese and Hindi put the letters of the system behind Sofia Sans', () => {
    expect(declared(lang(':lang(zh-CN)'), '--sans')).toMatch(/^'Sofia Sans', 'PingFang SC'/)
    expect(declared(lang(':lang(hi)'), '--sans')).toMatch(/^'Sofia Sans', 'Kohinoor Devanagari'/)
  })
})

describe('measures by name', () => {
  // The checked values that cannot be a base name, each with where it is (a piece of its line) and its reason. A finding
  // is excused only on a line that holds `where`, with the same property and value.
  const exceptions: Array<{ where: string; property: string; value: string; reason: string }> = [
    { where: '.file-thumb {', property: 'block-size', value: '56px', reason: 'size of an image thumbnail' },
    { where: '.cell-files .file-thumb', property: 'block-size', value: '32px', reason: 'size of an image thumbnail in a cell' },
    { where: 'logo', property: 'block-size', value: '30px', reason: 'the VillApps logo is a square drawn at 30px' },
    { where: 'logo', property: 'block-size', value: '1.875rem', reason: 'height of the client logo' },
    { where: 'scan', property: 'block-size', value: '380px', reason: 'canvas of the 3D scan viewer' },
    { where: '.file-player', property: 'max-block-size', value: '360px', reason: 'ceiling of a video player' },
    { where: 'icon', property: 'height', value: '15px', reason: 'size of an icon' },
    { where: '.sr-only', property: 'height', value: '1px', reason: 'the hidden text for screen readers is one pixel' },
    { where: '.sr-only', property: 'margin', value: '-1px', reason: 'the hidden text for screen readers is one pixel' },
    { where: 'file-input', property: 'block-size', value: '1px', reason: 'the hidden file input is one pixel' },
    { where: 'var(--height)', property: 'min-block-size', value: 'var(--height)', reason: 'height an app gives to a cell of its layout' },
    { where: 'var(--height)', property: 'block-size', value: 'var(--height)', reason: 'height an app gives to a cell of its layout' },
    { where: 'var(--height)', property: 'max-block-size', value: 'var(--height)', reason: 'height an app gives to a cell of its layout' },
    { where: '.villapps-embed :is(input, select, textarea)', property: 'font-size', value: '1rem', reason: 'with less than 16px iOS zooms the page in when a field is tapped' },
    { where: '.content { padding: 0; padding-inline-end', property: 'padding-inline-end', value: '1px', reason: 'printing: keeps the right edge of the cards inside the sheet' },
    { where: '.chart-svg', property: 'font-size', value: '11px', reason: 'the labels of a chart are drawn small so they do not overlap' },
    { where: 'code, pre {', property: 'font-size', value: '0.85em', reason: 'code follows the size of the text it is in' },
  ]

  it('the base stylesheet has no loose measure besides the listed exceptions', () => {
    const source = read('styles.css')
    const lines = source.split('\n')
    const excused = (f: { line: number; property: string; value: string }) =>
      exceptions.some((e) => e.property === f.property && e.value === f.value && lines[f.line - 1]!.includes(e.where))
    // The sheet is where the names are defined: their own declarations are not redefinitions.
    const loose = cssMeasureFindings(source, 'styles.css').filter((f) => !f.property.startsWith('--') && !excused(f))
    expect(loose.map((f) => `${f.line}: ${f.property}: ${f.value}`)).toEqual([])
    for (const e of exceptions) expect(e.reason.length, `${e.property} ${e.value}`).toBeGreaterThan(0)
  })

  it('the sheets of the ready-made pieces have no loose measure, without exceptions', () => {
    const sheets = (readdirSync(join(here, 'pieces')) as string[]).filter((f) => f.endsWith('.css'))
    expect(sheets.length).toBeGreaterThan(0)
    const loose = sheets.flatMap((f) => cssMeasureFindings(read(join('pieces', f)), f).map((x) => `${f}:${x.line}: ${x.property}: ${x.value}`))
    expect(loose).toEqual([])
  })

  it('the names the check suggests are the ones of the sheet, with the same sizes', () => {
    const px = (value: string) => (value.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value))
    for (const [name, size] of Object.entries(MEASURE_NAMES).flatMap(([, names]) => Object.entries(names))) {
      expect(declared(light, name), `${name} is in :root`).toBeDefined()
      expect(px(declared(light, name)!), name).toBe(size)
    }
  })
})
