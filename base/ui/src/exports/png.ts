// A chart's image: its SVG with the computed styles written onto each element (outside the page there is no
// stylesheet or variables), its title on top and its legend below, over the card's background and at double size.

/** What decides how a drawing element looks. */
export const SVG_STYLES = [
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'paint-order',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'direction', 'visibility', 'display',
  'stop-color', 'stop-opacity', 'transform', 'transform-origin', 'transform-box',
] as const

export interface Drawing {
  /** The whole SVG, with nothing from outside. */
  markup: string
  width: number
  height: number
}

/** The drawing with the styles inside. `width` and `height` are its units (those of its `viewBox`, or what it occupies). */
export function standaloneSvg(svg: SVGSVGElement, styleOf: (el: Element) => CSSStyleDeclaration = getComputedStyle): Drawing {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const from = [svg, ...svg.querySelectorAll('*')]
  const to = [copy, ...copy.querySelectorAll('*')]
  from.forEach((el, i) => {
    const style = styleOf(el)
    const target = to[i] as SVGElement
    for (const name of SVG_STYLES) {
      const value = style.getPropertyValue(name)
      if (value) target.style.setProperty(name, value)
    }
    target.removeAttribute('class')
    for (const a of [...target.attributes]) if (/^on/i.test(a.name)) target.removeAttribute(a.name)
  })
  // What is being dragged to zoom in is not part of the chart.
  svg.querySelectorAll('.chart-brush').forEach((el) => to[from.indexOf(el)]?.remove())
  const box = svg.viewBox?.baseVal
  const rect = svg.getBoundingClientRect()
  const width = box?.width || rect.width || Number(svg.getAttribute('width')) || 640
  const height = box?.height || rect.height || Number(svg.getAttribute('height')) || 360
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(width))
  copy.setAttribute('height', String(height))
  if (!box?.width) copy.setAttribute('viewBox', `0 0 ${width} ${height}`)
  return { markup: new XMLSerializer().serializeToString(copy), width, height }
}

export interface LegendEntry {
  name: string
  color: string
}

/** The legend shown next to the drawing, without the turned-off items. */
export function legendOf(svg: SVGSVGElement, styleOf: (el: Element) => CSSStyleDeclaration = getComputedStyle): LegendEntry[] {
  const list = svg.closest('.chart-card')?.querySelector('.chart-legend')
  return [...(list?.querySelectorAll('li') ?? [])]
    .filter((li) => !li.querySelector('[aria-pressed="false"]'))
    .map((li) => ({ name: li.textContent?.trim() ?? '', color: styleOf(li.querySelector('.chart-swatch') ?? li).backgroundColor }))
}

const SCALE = 2
const PAD = 16

/** A chart's PNG. Rejects if the browser could not draw it: it never delivers an empty image. */
export async function chartPng(svg: SVGSVGElement, title: string): Promise<Blob> {
  const drawing = standaloneSvg(svg)
  const legend = legendOf(svg)
  const card = getComputedStyle(svg.closest('.chart-card') ?? document.body)
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing.markup)}`
  await image.decode()

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  const width = drawing.width + PAD * 2
  const font = (px: number, weight = 400) => `${weight} ${px}px ${card.fontFamily || 'sans-serif'}`
  const rtl = card.direction === 'rtl'
  // The title and the legend are split into lines that fit.
  ctx.font = font(16, 600)
  const titleLines = wrap(title, width - PAD * 2, (s) => ctx.measureText(s).width)
  ctx.font = font(12)
  const rows: Array<Array<LegendEntry & { w: number }>> = [[]]
  let used = 0
  for (const entry of legend) {
    const w = ctx.measureText(entry.name).width + 32
    if (used + w > width - PAD * 2 && rows.at(-1)!.length > 0) {
      rows.push([])
      used = 0
    }
    rows.at(-1)!.push({ ...entry, w })
    used += w
  }
  const top = PAD + titleLines.length * 22 + (titleLines.length ? 6 : 0)
  const bottom = legend.length ? rows.length * 20 + 10 : 0
  const height = top + drawing.height + bottom + PAD
  canvas.width = Math.round(width * SCALE)
  canvas.height = Math.round(height * SCALE)
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = opaque(card.backgroundColor) ? card.backgroundColor : '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textAlign = 'start'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = card.color || '#000000'
  ctx.font = font(16, 600)
  titleLines.forEach((line, i) => ctx.fillText(line, rtl ? width - PAD : PAD, PAD + 11 + i * 22))
  ctx.drawImage(image, PAD, top, drawing.width, drawing.height)
  ctx.font = font(12)
  rows.forEach((row, r) => {
    let x = rtl ? width - PAD : PAD
    const y = top + drawing.height + 20 + r * 20
    for (const entry of row) {
      ctx.fillStyle = entry.color
      ctx.fillRect(rtl ? x - 12 : x, y - 6, 12, 12)
      ctx.fillStyle = card.color || '#000000'
      ctx.fillText(entry.name, rtl ? x - 18 : x + 18, y)
      x += rtl ? -entry.w : entry.w
    }
  })
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('png'))), 'image/png'))
}

const opaque = (color: string) => color !== '' && color !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(color)

/** A text in lines of at most `max`, by words (a wider word stays whole on its own line). */
export function wrap(text: string, max: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1)
    if (last !== undefined && measure(`${last} ${word}`) <= max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

/** The title as a file name on any system. */
export function fileStem(title: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = title.replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80)
  return clean || 'chart'
}
