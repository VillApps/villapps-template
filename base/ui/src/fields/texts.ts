import { deviceNumber, MEASURES, parseDeviceValue, parseReading, type AppCurrency, type ReadingMeasure } from '../../../sdk'
import type { Translate } from '../i18n/I18n'

// How the values of the field types are read, in the language of whoever is looking and with Latin digits in all of them.

const LOCALES: Record<string, string> = { es: 'es-MX', en: 'en-US', 'zh-CN': 'zh-Hans-CN', zh: 'zh-Hans-CN', ru: 'ru-RU', hi: 'hi-IN-u-nu-latn', ar: 'ar-u-nu-latn' }
/** The `locale` used to write amounts, numbers and times of an interface language. */
export const localeOf = (language: string): string => LOCALES[language] ?? LOCALES[language.split('-')[0]!] ?? language

// `Intl` accepts the text of a number and writes it exactly; TypeScript's types only allow literals.
const exact = (text: string) => text as unknown as number

/** An amount with the app's currency (no code, `$`); the text as is if it is not a number. */
export function currencyText(value: string | number, currency: AppCurrency | undefined, language: string): string {
  const text = String(value).trim()
  if (!/^-?\d+(\.\d+)?$/.test(text)) return String(value)
  const digits = currency?.decimals ?? 2
  const options: Intl.NumberFormatOptions = { minimumFractionDigits: digits, maximumFractionDigits: digits }
  const positive = text.replace(/^-/, '')
  const code = currency?.code ?? 'USD'
  let out: string
  try {
    out = new Intl.NumberFormat(localeOf(language), { ...options, style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(exact(positive))
  } catch {
    // A code this machine does not know is written as is, never as another currency.
    out = `${code} ${new Intl.NumberFormat(localeOf(language), options).format(exact(positive))}`
  }
  // A negative that rounds to zero carries no sign.
  return text.startsWith('-') && /[1-9]/.test(out) ? `-${out}` : out
}

/** The symbol of the app's currency, to place next to the control. */
export function currencySymbol(currency: AppCurrency | undefined, language: string): string {
  const code = currency?.code ?? 'USD'
  try {
    const parts = new Intl.NumberFormat(localeOf(language), { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0)
    return parts.find((p) => p.type === 'currency')?.value ?? code
  } catch {
    return code
  }
}

// The time is written as the language of whoever is looking writes it, like the others on the page: the region from `localeOf` forced 12-hour time.
const shortTime = (at: string, language: string): string =>
  new Intl.DateTimeFormat(language, { numberingSystem: 'latn', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(at))

const plainNumber = (n: number, language: string, grouping: boolean): string =>
  new Intl.NumberFormat(localeOf(language), { maximumFractionDigits: 6, useGrouping: grouping }).format(n)

/** A reading with its unit, reference, time and origin; the text as is if it does not have its form. */
export function readingText(value: string, measure: ReadingMeasure | undefined, language: string, t: Translate): string {
  const r = parseReading(value, measure)
  if (!r) return value
  const unit = measure ? MEASURES[measure].unit : ''
  const number = plainNumber(r.number, language, measure === 'steps' || measure === 'light')
  let head = unit === null ? `${number} ${t('field.reading.steps')}` : unit === '' ? number : unit === '°' ? `${number}°` : `${number} ${unit}`
  if (r.format > 1) return `${head} · ${t('field.reading.newer')}`
  if (!r.fits) return `${head} · ${t('field.reading.outside')}`
  if (r.keys.prec !== undefined) head += ` ± ${r.keys.prec} m`
  const parts = [head]
  const ref = { verdadero: 'true', magnetico: 'magnetic', elipsoide: 'ellipsoid' }[r.keys.ref ?? '']
  if (ref) parts.push(t(`field.reading.${ref}`))
  if (r.keys.int === '1') parts.push(t('field.reading.interrupted'))
  if (r.at === null) return [...parts, `${t('field.reading.hand')}, ${t('field.reading.no_time')}`].join(' · ')
  return [...parts, shortTime(r.at, language), r.origin === 'sensor' ? t('field.reading.sensor') : r.origin === 'mano' ? t('field.reading.hand') : r.origin].join(' · ')
}

/** A device's value with its unit and, if `full`, its time and origin; the literal as is if it is not understood. */
export function deviceText(literal: string, language: string, t: Translate, full: boolean): string {
  const v = parseDeviceValue(literal)
  if (!v || v.format > 1) return literal
  // A text that looks like a number ("007", "12.50") is shown as is: only the canonical form is formatted.
  const value = v.number !== null && deviceNumber(v.number) === v.text ? plainNumber(v.number, language, false) : v.text
  const parts = [v.unit ? `${value} ${v.unit}` : value]
  if (!full || v.at === null) return parts[0]!
  parts.push(shortTime(v.at, language), v.origin === 'aparato' ? t('device.origin.device') : v.origin === 'mano' ? t('device.origin.hand') : (v.origin ?? ''))
  return parts.join(' · ')
}
