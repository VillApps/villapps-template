// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { cssMeasureFindings, describeMeasureFinding, viewMeasureFindings } from './measures.mjs'

const css = (text: string) => cssMeasureFindings(text, 'app/x.css')
const view = (text: string) => viewMeasureFindings(text, 'app/x.tsx')
const pairs = (found: { property: string; value: string }[]) => found.map((f) => `${f.property}: ${f.value}`)

describe('cssMeasureFindings', () => {
  it('flags px, rem and em lengths in checked properties, one finding per value, with its line', () => {
    const found = css('.a {\n  padding: 4px 1rem;\n  margin-top: 0.5em;\n  gap: 12px;\n}')
    expect(found.map((f) => [f.line, f.property, f.value])).toEqual([
      [2, 'padding', '4px'],
      [2, 'padding', '1rem'],
      [3, 'margin-top', '0.5em'],
      [4, 'gap', '12px'],
    ])
    expect(found[0]?.file).toBe('app/x.css')
  })

  it('allows zero, percentages, viewport and container units, keywords, unitless numbers and base names', () => {
    const text = `.a { padding: 0 0px 5%; margin: auto; top: 10vh; left: 4cqw; height: 100dvh; min-height: fit-content;
      border-radius: var(--radius); gap: var(--space-3, 8px); font-size: var(--text-body); inset: inherit; max-height: none; }`
    expect(css(text)).toEqual([])
  })

  it('flags var() of a name that is not a base measure, even with a fallback', () => {
    expect(pairs(css('.a { padding: var(--mine); gap: var(--mine, 8px); margin: var(--space-9) }'))).toEqual([
      'padding: var(--mine)',
      'gap: var(--mine, 8px)',
      'margin: var(--space-9)',
    ])
  })

  it('accepts calc, min, max and clamp of allowed values and edge compensation of 1 to 3px, and flags the rest', () => {
    expect(css('.a { padding: calc(var(--space-3) - 1px); margin-left: calc(var(--space-3) + 3px); height: clamp(10vh, 50%, 90vh); gap: min(4%, var(--space-5)) }')).toEqual([])
    const found = css('.a { padding: calc(var(--space-3) + 4px); margin: max(10px, 5%); top: calc(100% - 2.5rem) }')
    expect(pairs(found)).toEqual(['padding: calc(var(--space-3) + 4px)', 'margin: max(10px, 5%)', 'top: calc(100% - 2.5rem)'])
  })

  it('does not treat 1 to 3px outside calc as compensation', () => {
    expect(pairs(css('.a { padding: 2px; margin: 1px 3px }'))).toEqual(['padding: 2px', 'margin: 1px', 'margin: 3px'])
  })

  it('checks only the size of the font shorthand', () => {
    expect(pairs(css('.a { font: bold 13px/1.4 "Sofia Sans", Arial; }'))).toEqual(['font: 13px'])
    expect(css('.a { font: 400 var(--text-body)/1.4 var(--sans); }')).toEqual([])
    expect(css('.a { font: 600 1rem/20px system-ui }')).toHaveLength(1)
  })

  it('reads declarations inside nested @media, @supports, @container and @layer blocks', () => {
    const text = `@layer base { @media (min-width: 40rem) { @supports (display: grid) { .a { padding: 6px } } }
      @container card (width > 20px) { .b { border-top-left-radius: 4px; } } }`
    expect(css(text).map((f) => [f.line, f.property])).toEqual([[1, 'padding'], [2, 'border-top-left-radius']])
  })

  it('leaves widths, grid tracks, borders, outlines, shadows, preludes and custom properties free', () => {
    const text = `:root { --mine: 12px; }
      @media (max-width: 600px) { .a { width: 320px; min-width: 10rem; grid-template-columns: 120px 1fr; border: 2px solid red; outline: 3px solid; box-shadow: 0 4px 12px #000; flex-basis: 8px; line-height: 20px; } }`
    expect(css(text)).toEqual([])
  })

  it('ignores !important', () => {
    expect(css('.a { padding: 0 !important; margin: var(--space-3) !important }')).toEqual([])
    expect(pairs(css('.a { padding: 8px !important }'))).toEqual(['padding: 8px'])
  })

  it('accepts an exception with a reason on the line of the value, and not without a reason', () => {
    const text = '.a {\n  padding: 7px; /* own-measure: aligns with the logo */\n  margin: 7px; /* own-measure: */\n  gap: 7px; /* own-measure */\n  top: 7px;\n}'
    expect(css(text).map((f) => f.line)).toEqual([3, 4, 5])
  })

  it('keeps line numbers across comments, strings and url()', () => {
    const text = '/* one\n two\n three */\n.a::before { content: "a;b{c}"; }\n.b { background: url(data:image/png;base64,AAA); /* x\n y */ padding: 9px }'
    expect(css(text).map((f) => [f.line, f.value])).toEqual([[6, '9px']])
  })

  it('does not read a loose value out of a comment', () => {
    expect(css('.a { /* padding: 9px; */ margin: 0 }')).toEqual([])
  })

  it('reads a value that spans several lines at the line where each part is', () => {
    expect(css('.a {\n  padding:\n    var(--space-3)\n    10px;\n}').map((f) => f.line)).toEqual([4])
  })

  it('suggests the nearest base name by property family', () => {
    const found = css('.a { padding: 11px; font-size: 16px; height: 30px; min-height: 44px; border-radius: 6px; max-height: 20px; block-size: 100px; margin-left: -8px; top: 1.5rem }')
    expect(found.map((f) => f.suggestion)).toEqual([
      'var(--space-4)',
      'var(--text-body)',
      'var(--control-height)',
      'var(--control-height)',
      'var(--radius)',
      'var(--space-5)',
      null,
      'calc(var(--space-3) * -1)',
      'var(--space-6)',
    ])
  })
})

describe('viewMeasureFindings', () => {
  it('flags a non-zero number and a string with px in style, with the line of the value', () => {
    const text = `export const A = () => (
  <div style={{
    padding: 8,
    margin: '12px',
    gap: 0,
  }} />
)`
    expect(view(text).map((f) => [f.line, f.property, f.value, f.suggestion])).toEqual([
      [3, 'padding', '8', 'var(--space-3)'],
      [4, 'margin', '12px', 'var(--space-4)'],
    ])
  })

  it('reads camelCase properties and allows base names, percentages and keywords', () => {
    const text = `const A = () => <p style={{ paddingInline: 'var(--space-3)', fontSize: 'var(--text-body)', height: '100%', marginBlockStart: 'auto', borderStartStartRadius: 4, width: 320, border: '2px solid red', lineHeight: 1.4 }} />`
    expect(pairs(view(text))).toEqual(['borderStartStartRadius: 4'])
  })

  it('reads nested objects and spreads of object literals', () => {
    const text = `const A = () => <p style={{ ...{ top: 5 }, ...(cond ? { left: 3 } : {}), nested: { gap: '6px' } }} />`
    expect(pairs(view(text))).toEqual(['top: 5', 'left: 3', 'gap: 6px'])
  })

  it('accepts no-substitution templates and checks them, and skips dynamic values', () => {
    const text = 'const A = () => <p style={{ padding: `10px`, margin: `${x}px`, gap: size, top: n * 2, height: calc }} />'
    expect(pairs(view(text))).toEqual(['padding: 10px'])
  })

  it('accepts an exception comment with a reason on the line of the value, in both forms', () => {
    const text = `const A = () => <p style={{
  padding: 7, // own-measure: lines up with the logo
  margin: 7, // own-measure:
  gap: 7, /* own-measure: matches the chart */
  top: 7,
}} />`
    expect(view(text).map((f) => f.line)).toEqual([3, 5])
  })

  it('ignores objects that are not the style attribute', () => {
    const text = `const css = { padding: 8 }
const A = () => <Box sx={{ padding: 8 }} className={cls} data={{ margin: 4 }} style={styles.row} />`
    expect(view(text)).toEqual([])
  })

  it('works on a .tsx with types and generics', () => {
    const text = `function A<T>({ rows }: { rows: T[] }) { return <ul style={{ gap: 6 } as React.CSSProperties}>{rows.map((r, i) => <li key={i} style={{ padding: '4px 0' }} />)}</ul> }`
    expect(pairs(view(text))).toEqual(['gap: 6', 'padding: 4px'])
  })
})

describe('loose measures that the first version let through', () => {
  it('reads a const object that style refers to, from any scope', () => {
    const text = `const row = { padding: 8 }
function A() { const inner = { gap: '6px' }; return <><p style={row} /><p style={inner} /><p style={other} /></> }
const other = { margin: 0, top: 2 }`
    expect(pairs(view(text))).toEqual(['padding: 8', 'gap: 6px', 'top: 2'])
  })

  it('reads objects typed or cast as CSSProperties, in .tsx and in .ts', () => {
    const text = `const a: React.CSSProperties = { padding: 8 }
const b = { margin: 12 } satisfies CSSProperties
const c = { gap: 4 } as React.CSSProperties
const d: Record<string, CSSProperties> = { x: { top: 5 } }
const free = { padding: 9 }`
    expect(pairs(view(text))).toEqual(['padding: 8', 'margin: 12', 'gap: 4', 'top: 5'])
    expect(pairs(viewMeasureFindings(text, 'app/x.ts'))).toEqual(['padding: 8', 'margin: 12', 'gap: 4', 'top: 5'])
    expect(pairs(viewMeasureFindings('const a = <CSSProperties>{ padding: 7 }', 'app/x.ts'))).toEqual(['padding: 7'])
  })

  it('checks every static branch of a conditional, || and ??', () => {
    const text = `const A = () => <p style={{ padding: on ? 8 : 12, margin: a || 8, top: b ?? '6px', left: c ? 'var(--space-3)' : 0, gap: d && 5 }} />`
    expect(pairs(view(text))).toEqual(['padding: 8', 'padding: 12', 'margin: 8', 'top: 6px', 'gap: 5'])
  })

  it('checks a style that is itself a conditional of objects', () => {
    expect(pairs(view('const A = () => <p style={on ? { padding: 8 } : other} />'))).toEqual(['padding: 8'])
  })

  it('reads computed keys with a string literal', () => {
    expect(pairs(view('const A = () => <p style={{ ["padding"]: 8, [`margin`]: 4, [dyn]: 9 }} />'))).toEqual(['padding: 8', 'margin: 4'])
  })

  it('reads React.createElement with a style prop', () => {
    const text = `const a = React.createElement('div', { style: { padding: 8 } })
const b = createElement(X, { style, id: 1 })
const style = { gap: 5 }`
    expect(pairs(view(text))).toEqual(['padding: 8', 'gap: 5'])
  })

  it('flags redefining a base measure name in CSS, with no suggestion, and leaves other custom properties free', () => {
    const found = css(':root { --space-3: 10px; --mine: 12px }\n.b { --control-height: 50px !important; }')
    expect(found.map((f) => [f.line, f.property, f.value, f.suggestion])).toEqual([
      [1, '--space-3', '10px', null],
      [2, '--control-height', '50px', null],
    ])
  })

  it('flags redefining a base measure name in a view style, and not an own-measure comment for it', () => {
    const found = view(`const A = () => <p style={{ '--space-3': '10px', ['--radius']: 4, '--mine': '8px' }} />`)
    expect(found.map((f) => [f.property, f.value, f.suggestion])).toEqual([['--space-3', '10px', null], ['--radius', '4', null]])
  })

  it('says that a base name is not redefined', () => {
    const f = css(':root { --space-3: 10px }')[0]!
    expect(describeMeasureFinding(f, 'en')).toContain('does not redefine')
    expect(describeMeasureFinding(f, 'es')).toContain('no redefine')
    expect(describeMeasureFinding(f, 'en')).not.toContain('own-measure')
  })

  it('reads !important without a space', () => {
    expect(pairs(css('.a { padding:13px!important; margin:0!important; gap:var(--space-3)!important }'))).toEqual(['padding: 13px'])
  })

  it('allows 1 to 3px in a math function only next to a base name', () => {
    expect(css('.a { padding: calc(var(--space-3) - 2px); top: clamp(var(--space-1), 5%, 3px) }')).toEqual([])
    expect(pairs(css('.a { padding: calc(3px); margin: calc(100% - 1px); gap: min(2px, 5%) }'))).toEqual(['padding: calc(3px)', 'margin: calc(100% - 1px)', 'gap: min(2px, 5%)'])
  })

  it('allows viewport units for spacing, position and height, but not for a font size', () => {
    expect(css('.a { padding: 2vw; top: 5vh; height: 50dvh; min-height: 10svh }')).toEqual([])
    expect(pairs(css('.a { font-size: 2vw; font: 600 3vmin/1.2 sans-serif }'))).toEqual(['font-size: 2vw', 'font: 3vmin'])
    expect(pairs(css('.a { font-size: clamp(var(--text-body), 2vw, var(--text-title)) }'))).toEqual(['font-size: clamp(var(--text-body), 2vw, var(--text-title))'])
    expect(pairs(view(`const A = () => <p style={{ fontSize: '2vw', padding: '2vw' }} />`))).toEqual(['fontSize: 2vw'])
  })

  it('counts an own-measure exception in a view only inside a comment', () => {
    const text = `const A = () => <div>
  <p title="own-measure: x" style={{ padding: 7 }} />
  <p style={{ padding: 7 }} /> {/* own-measure: aligns with the logo */}
  <p style={{ padding: 7, // own-measure: aligns
  }} />
  <p style={{ padding: 7, /* own-measure */ margin: 7 }} />
</div>`
    expect(view(text).map((f) => [f.line, f.property])).toEqual([[2, 'padding'], [6, 'padding'], [6, 'margin']])
  })
})

describe('describeMeasureFinding', () => {
  const withName = { file: 'app/x.css', line: 7, property: 'padding', value: '11px', suggestion: 'var(--space-4)' }
  const withoutName = { file: 'app/x.tsx', line: 3, property: 'height', value: '90px', suggestion: null }

  it('says it in one line, in Spanish and in English, with the name and how to make an exception', () => {
    const es = describeMeasureFinding(withName, 'es')
    const en = describeMeasureFinding(withName, 'en')
    expect(es.startsWith('app/x.css:7  padding: 11px → var(--space-4)')).toBe(true)
    expect(es).toContain('own-measure: <motivo>')
    expect(en.startsWith('app/x.css:7  padding: 11px → var(--space-4)')).toBe(true)
    expect(en).toContain('own-measure: <reason>')
    expect(es).not.toContain('\n')
  })

  it('uses the comment form of the file kind', () => {
    expect(describeMeasureFinding(withName, 'en')).toContain('/* own-measure: <reason> */')
    expect(describeMeasureFinding(withoutName, 'en')).toContain('// own-measure: <reason>')
  })

  it('without a suggestion, says to use a base name or write the exception with its reason', () => {
    expect(describeMeasureFinding(withoutName, 'es')).toContain('usa un nombre de medida de la base')
    expect(describeMeasureFinding(withoutName, 'en')).toContain('use a measure name from the base')
    expect(describeMeasureFinding(withoutName, 'en')).not.toContain('→ var(')
  })

  it('defaults to English', () => {
    expect(describeMeasureFinding(withName)).toBe(describeMeasureFinding(withName, 'en'))
  })

  it('reads one member of a const object of styles, by dot or by brackets', () => {
    const text = [
      'const styles = { box: { padding: 10 }, ok: { margin: 0 } }',
      'export const A = () => <div style={styles.box} />',
      "export const B = () => <div style={styles['ok']} />",
    ].join('\n')
    expect(viewMeasureFindings(text, 'app/a.tsx').map((f) => `${f.line} ${f.property} ${f.value}`)).toEqual(['1 padding 10'])
  })
})
