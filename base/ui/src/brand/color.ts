import type { Brand } from '../../../sdk'

// From the brand's colors to the ones the interface uses, in both themes. Pure functions. WCAG 2.1 contrast: text
// at 4.5:1 and up and non-text at 3:1. The light accent is the color as is (it is the brand); the dark one, the
// same hue lightened. What is written or drawn on top of the page carries its own variant, which is always readable.

const HEX = /^#[0-9a-fA-F]{6}$/
/** The surface of each theme in `styles.css`, and the background, over which it is read. */
export const GROUNDS = { light: ['#ffffff', '#f4f4f2'], dark: ['#11161e', '#090c11'] } as const

type Hsl = { h: number; s: number; l: number }

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

/** The text over a color: white if it reaches 4.5:1; otherwise black, which then always reaches it. */
export const textOver = (color: string): '#ffffff' | '#000000' => (contrast(color, '#ffffff') >= 4.5 ? '#ffffff' : '#000000')

function toHsl(hex: string): Hsl {
  const [r, g, b] = channels(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)), l }
}

function toHex({ h, s, l }: Hsl): string {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

/** The same hue, made lighter or darker bit by bit until it contrasts that much with all those backgrounds. */
function readable(color: string, grounds: readonly string[], ratio: number, towards: 'lighter' | 'darker'): string {
  const base = toHsl(color)
  let hex = color
  for (let l = base.l; grounds.some((g) => contrast(hex, g) < ratio) && l !== (towards === 'lighter' ? 1 : 0); ) {
    l = towards === 'lighter' ? Math.min(1, l + 0.02) : Math.max(0, l - 0.02)
    hex = toHex({ ...base, l })
  }
  return hex
}

/** The second hue when the brand does not give one: the neighboring one, saturated and a bit lighter. */
export function secondOf(color: string): string {
  const { h, l } = toHsl(color)
  return toHex({ h: h - 24, s: 1, l: Math.min(0.95, l + 0.05) })
}

export interface Accent {
  /** The color of buttons and of what is chosen. */
  accent: string
  /** What is written over it. */
  text: string
  /** Links and other text in the brand color over the page. */
  ink: string
  /** The focus, the borders and the first two series of the charts. */
  line: string
  second: string
}

export function accentOf(color: string, second: string | null, theme: 'light' | 'dark'): Accent {
  const grounds = GROUNDS[theme]
  const towards = theme === 'light' ? 'darker' : 'lighter'
  const lighter = (hex: string) => {
    const hsl = toHsl(hex)
    return readable(toHex({ ...hsl, l: Math.min(1, hsl.l + 0.12) }), grounds, 3, 'lighter')
  }
  const accent = theme === 'light' ? color : lighter(color)
  const other = second ?? secondOf(color)
  return {
    accent,
    text: textOver(accent),
    ink: readable(accent, grounds, 4.5, towards),
    line: readable(accent, grounds, 3, towards),
    second: theme === 'light' ? readable(other, grounds, 3, towards) : lighter(other),
  }
}

/** The `styles.css` variables a brand with a color sets; without a color, none (the VillApps look). */
export function brandVariables(brand: Brand | null): Record<string, string> {
  if (!brand?.color || !HEX.test(brand.color)) return {}
  const second = brand.second_color && HEX.test(brand.second_color) ? brand.second_color : null
  const out: Record<string, string> = {}
  for (const theme of ['light', 'dark'] as const) {
    for (const [name, value] of Object.entries(accentOf(brand.color, second, theme))) out[`--brand-${name}-${theme}`] = value
  }
  return out
}
