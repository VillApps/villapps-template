import type { CodeFormat, FieldTypeKeys, ReadingMeasure } from './types'

// The values of the field types, as the engine stores them: reading them to display them, assembling what was typed
// and giving the hint right away. Pure functions, no React or network; whoever decides whether a value is saved is the
// engine, which validates it through every path.

// — digits —

const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

function toLatin(c: string): string {
  const n = c.charCodeAt(0)
  if (n >= 0x660 && n <= 0x669) return String(n - 0x660)
  if (n >= 0x6f0 && n <= 0x6f9) return String(n - 0x6f0)
  if (n === 0x66b) return '.'
  if (n === 0x66c || n === 0x60c) return ','
  return c
}

/** What is typed into a number, a code or a reading: Arabic and Persian digits to Latin, without direction marks or the Arabic thousands separator. */
export function latinInput(text: string): string {
  return [...text.replace(BIDI, '').replace(/\u066c/g, '')].map(toLatin).join('')
}

/** What is typed into a location: like `latinInput`, but the Arabic thousands separator also separates latitude from longitude. */
export function latinLocationInput(text: string): string {
  return [...text.replace(BIDI, '')].map(toLatin).join('')
}

// — code —

const CHECKED: Partial<Record<CodeFormat, number>> = { ean13: 13, ean8: 8, upc_a: 12, itf14: 14 }

/** What each symbology is called, the same in every language. */
export const CODE_FORMAT_NAMES: Record<CodeFormat, string> = {
  ean13: 'EAN-13', ean8: 'EAN-8', upc_a: 'UPC-A', upc_e: 'UPC-E', code39: 'Code 39', code93: 'Code 93', code128: 'Code 128',
  itf14: 'ITF-14', codabar: 'Codabar', qr: 'QR', datamatrix: 'Data Matrix', pdf417: 'PDF417', aztec: 'Aztec',
}

function hasCheckDigit(text: string, length: number): boolean {
  if (text.length !== length || !/^[0-9]+$/.test(text)) return false
  const digits = [...text].map(Number)
  const last = digits.pop()!
  const sum = digits.reverse().reduce((acc, n, i) => acc + (i % 2 === 0 ? n * 3 : n), 0)
  return (10 - (sum % 10)) % 10 === last
}

function upcE(text: string): boolean {
  if (!/^[01][0-9]{7}$/.test(text)) return false
  const n = text[0]!
  const x = text.slice(1, 7)
  const c = text[7]!
  const last = x[5]!
  const full =
    last <= '2' ? `${n}${x.slice(0, 2)}${last}0000${x.slice(2, 5)}${c}`
    : last === '3' ? `${n}${x.slice(0, 3)}00000${x.slice(3, 5)}${c}`
    : last === '4' ? `${n}${x.slice(0, 4)}00000${x[4]}${c}`
    : `${n}${x.slice(0, 5)}0000${last}${c}`
  return hasCheckDigit(full, 12)
}

function fitsFormat(text: string, format: CodeFormat): boolean {
  const length = CHECKED[format]
  if (length) return hasCheckDigit(text, length)
  if (format === 'upc_e') return upcE(text)
  if (format === 'code39') return /^[0-9A-Z\-. $/+%]{1,43}$/.test(text)
  if (format === 'codabar') return /^[A-Da-d][0-9\-$:/.+]+[A-Da-d]$/.test(text)
  return true
}

export type CodeCheck =
  /** It fits; `format` is the symbology checked, or `null` if none can be checked in typed text. */
  | { ok: true; format: CodeFormat | null }
  /** `check_digit`: it has the shape and the check digit fails; `shape`: it has the shape of none. */
  | { ok: false; reason: 'check_digit' | 'shape'; formats: CodeFormat[] }

/** Is the text a code of any of `formats`? Without them, any non-empty text. */
export function checkCode(text: string, formats: CodeFormat[] | undefined): CodeCheck {
  const v = text.trim()
  if (!formats || formats.length === 0) return v === '' ? { ok: false, reason: 'shape', formats: [] } : { ok: true, format: null }
  if (v === '') return { ok: false, reason: 'shape', formats }
  const comprobables: CodeFormat[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'code39', 'codabar']
  const fits = formats.filter((f) => fitsFormat(v, f))
  if (fits.length > 0) return { ok: true, format: fits.find((f) => comprobables.includes(f)) ?? null }
  const failed = formats.filter((f) => (CHECKED[f] !== undefined && v.length === CHECKED[f] && /^[0-9]+$/.test(v)) || (f === 'upc_e' && /^[01][0-9]{7}$/.test(v)))
  return failed.length > 0 ? { ok: false, reason: 'check_digit', formats: failed } : { ok: false, reason: 'shape', formats }
}

// — link —

export interface ParsedLink {
  /** What is saved: the trimmed text. */
  value: string
  /** What is opened (the canonical form of `URL`). */
  href: string
  /** The domain, for the list. */
  domain: string
}

// eslint-disable-next-line no-control-regex
const LINK = /^https:\/\/[^/?#@\\\x00-\x20\x7f-\x9f]+([/?#][^\\\x00-\x20\x7f-\x9f]*)?$/i
const INVISIBLE = /[\p{Cf}\p{Zl}\p{Zp}]/u

/** The link of a text: only `https`, without user or password, up to 2048 characters; `null` if it is not one. */
export function parseLink(text: unknown): ParsedLink | null {
  const value = typeof text === 'string' ? text.trim() : ''
  if (value === '' || [...value].length > 2048 || !LINK.test(value) || INVISIBLE.test(value)) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname === '' || url.username !== '' || url.password !== '') return null
    return { value, href: url.href, domain: url.hostname }
  } catch {
    return null
  }
}

// — nfc —

export const NFC_MAX_BYTES = 130
// eslint-disable-next-line no-control-regex
const NFC_BAD = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/

/** The text of a tag as it is saved (trimmed), or `null` if it does not fit in it. */
export function nfcText(text: string): string | null {
  const v = text.trim()
  return v !== '' && new TextEncoder().encode(v).length <= NFC_MAX_BYTES && !NFC_BAD.test(v) ? v : null
}

// — instants —

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/

function isRealInstant(text: string, fraction: boolean): boolean {
  const m = INSTANT.exec(text)
  if (!m || (m[1] && !fraction)) return false
  const t = Date.parse(text)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 19) === text.slice(0, 19)
}

/** The time of a literal: UTC to seconds. */
export const literalTime = (date: Date): string => `${date.toISOString().slice(0, 19)}Z`

// — location —

export interface ParsedLocation {
  lat: number
  lng: number
  /** Meters; `null` if a device did not take it. */
  accuracy: number | null
  /** ISO 8601 in UTC; `null` if a device did not take it. */
  at: string | null
}

/** A degree without padding zeros and with at most `decimals` decimals. */
const degree = (n: number, decimals: number): string => {
  const v = Number(n.toFixed(decimals))
  return (Object.is(v, -0) ? 0 : v).toFixed(decimals).replace(/\.?0+$/, '')
}

/** `lat,lng[,accuracy[,instant]]`, or what was typed with spaces; `null` if it is not a location. */
export function parseLocation(text: unknown): ParsedLocation | null {
  if (typeof text !== 'string') return null
  const parts = text.split(',').map((p) => p.trim())
  if (parts.length < 2 || parts.length > 4) return null
  const [lat, lng, accuracy = '', at = ''] = parts as [string, string, string?, string?]
  const grade = /^-?\d{1,3}(\.\d{1,6})?$/
  if (!grade.test(lat) || !grade.test(lng) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) return null
  if (accuracy !== '' && !/^\d{1,7}$/.test(accuracy)) return null
  if (at !== '' && !isRealInstant(at, true)) return null
  return { lat: Number(lat), lng: Number(lng), accuracy: accuracy === '' ? null : Number(accuracy), at: at === '' ? null : at }
}

/** The location as it is saved. */
export function locationLiteral(l: ParsedLocation): string {
  const base = `${degree(l.lat, 6)},${degree(l.lng, 6)}`
  const accuracy = l.accuracy === null ? '' : String(Math.min(9_999_999, Math.max(0, Math.round(l.accuracy))))
  if (l.at) return `${base},${accuracy},${l.at}`
  return accuracy === '' ? base : `${base},${accuracy}`
}

/** The coordinates for display: `19.43261, -99.13321` (5 decimals in the list, 6 in the detail view). */
export const locationText = (l: ParsedLocation, decimals = 5): string => `${degree(l.lat, decimals)}, ${degree(l.lng, decimals)}`

/** The link that opens that point on a map, outside the window. */
export const mapLink = (l: Pick<ParsedLocation, 'lat' | 'lng'>): ParsedLink => parseLink(`https://www.google.com/maps/search/?api=1&query=${degree(l.lat, 6)}%2C${degree(l.lng, 6)}`)!

// — reading —

export interface MeasureRule {
  /** The symbol, the same in every language; `null`: the word is supplied by the language (steps). */
  unit: string | null
  min: number
  max: number
  decimals: number
  keys: string[]
}

export const MEASURES: Record<ReadingMeasure, MeasureRule> = {
  inclination: { unit: '°', min: 0, max: 90, decimals: 1, keys: [] },
  heading: { unit: '°', min: 0, max: 359, decimals: 0, keys: ['cal', 'ref'] },
  altitude: { unit: 'm', min: -500, max: 9000, decimals: 1, keys: ['prec', 'ref'] },
  steps: { unit: null, min: 0, max: 9_999_999, decimals: 0, keys: ['desde', 'int'] },
  pressure: { unit: 'hPa', min: 300, max: 1100, decimals: 1, keys: [] },
  light: { unit: 'lx', min: 0, max: 999_999, decimals: 0, keys: [] },
  distance: { unit: 'm', min: 0, max: 1000, decimals: 2, keys: [] },
}
const KNOWN_KEYS = ['cal', 'ref', 'prec', 'desde', 'int']

export interface ParsedReading {
  number: number
  /** `null`: a loose number, by hand and without a time. */
  at: string | null
  origin: string
  keys: Record<string, string>
  /** 1, or that of `f=`: greater than 1, it was written by a newer version of the format. */
  format: number
  /** It meets the range, the decimals, the origin and the keys of its measure. */
  fits: boolean
}

const formatOf = (keys: Record<string, string>): number | null => (keys.f === undefined ? 1 : /^[1-9][0-9]{0,2}$/.test(keys.f) ? Number(keys.f) : null)

function pairsOf(list: string[], value: RegExp): Record<string, string> | null {
  if (list.length > 8) return null
  const keys: Record<string, string> = {}
  for (const pair of list) {
    const i = pair.indexOf('=')
    if (i < 0) return null
    const k = pair.slice(0, i)
    const v = pair.slice(i + 1)
    if (!/^[a-z]{1,8}$/.test(k) || !value.test(v) || Object.hasOwn(keys, k)) return null
    keys[k] = v
  }
  return keys
}

/** A stored reading, or `null` if the text does not have its shape. */
export function parseReading(text: string, measure?: ReadingMeasure): ParsedReading | null {
  const [num = '', at, origin, ...rest] = text.split(',')
  if (!/^-?[0-9]{1,9}(\.[0-9]{1,6})?$/.test(num)) return null
  if (at !== undefined && origin === undefined) return null
  if (at !== undefined && !isRealInstant(at, false)) return null
  if (origin !== undefined && !/^[a-z]{1,12}$/.test(origin)) return null
  const keys = pairsOf(rest, /^[A-Za-z0-9.:-]{1,32}$/)
  if (!keys) return null
  const format = formatOf(keys)
  if (format === null) return null
  const out: ParsedReading = { number: Number(num), at: at ?? null, origin: origin ?? 'mano', keys, format, fits: true }
  if (!measure || format > 1) return out
  const rule = MEASURES[measure]
  const decimals = (num.split('.')[1] ?? '').replace(/0+$/, '').length
  const keyFits = ([k, v]: [string, string]): boolean => {
    if (!rule.keys.includes(k)) return !KNOWN_KEYS.includes(k)
    if (k === 'ref') return (measure === 'heading' ? ['verdadero', 'magnetico'] : ['nmm', 'elipsoide']).includes(v)
    if (k === 'cal') return /^[0-3]$/.test(v)
    if (k === 'prec') return /^[0-9]{1,5}$/.test(v)
    if (k === 'desde') return isRealInstant(v, false)
    return v === '1'
  }
  out.fits =
    out.number >= rule.min && out.number <= rule.max && decimals <= rule.decimals &&
    (out.origin === 'sensor' || out.origin === 'mano') && Object.entries(keys).every(keyFits)
  return out
}

// — bluetooth and serial —

export interface ParsedDeviceValue {
  /** The value, unescaped. */
  text: string
  /** The value as a number, if it is one. */
  number: number | null
  at: string | null
  /** `aparato`, `mano` or another; `null` without a time. */
  origin: string | null
  unit: string | null
  format: number
}

const ESCAPED = /^(?:[^%]|%[0-9A-F]{2})+$/s
const DEVICE_NUMBER = /^-?[0-9]{1,15}(\.[0-9]{1,6})?$/

// eslint-disable-next-line no-control-regex
const escape = (text: string): string => text.replace(/[%,\x00-\x1f\x7f]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)
const unescape = (text: string): string => text.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))

/** A stored literal `value[,time,origin[,key=value…]]`, or `null` if it is not one. */
export function parseDeviceValue(literal: string): ParsedDeviceValue | null {
  if ([...literal].length > 2000) return null
  const [first = '', at, origin, ...rest] = literal.split(',')
  if (!ESCAPED.test(first)) return null
  if (at !== undefined && (origin === undefined || !isRealInstant(at, false) || !/^[a-z]{1,12}$/.test(origin))) return null
  const keys = pairsOf(rest, ESCAPED)
  if (!keys) return null
  const format = formatOf(keys)
  if (format === null) return null
  const isNumber = DEVICE_NUMBER.test(first)
  return {
    text: isNumber ? first : unescape(first),
    number: isNumber ? Number(first) + 0 : null,
    at: at ?? null,
    origin: origin ?? null,
    unit: keys.u === undefined ? null : unescape(keys.u),
    format,
  }
}

/** The number in its literal form (up to 6 decimals, halves away from zero, without padding zeros), or `null` if it does not fit. */
export function deviceNumber(n: number): string | null {
  if (!Number.isFinite(n)) return null
  const abs = Math.abs(n)
  const source = String(abs)
  const rounded = /e/i.test(source) ? Math.round(abs * 1e6) / 1e6 : Number(`${Math.round(Number(`${source}e6`))}e-6`)
  const text = rounded === 0 ? '0' : /e/i.test(String(rounded)) ? rounded.toFixed(6).replace(/\.?0+$/, '') : String(rounded)
  const signed = n < 0 && text !== '0' ? `-${text}` : text
  return DEVICE_NUMBER.test(signed) ? signed : null
}

/** What is typed into a `bluetooth` or `serial` field, to the literal that is saved (time from `now`, origin `mano`); `null` if it is not of its format. */
export function typedDeviceValue(text: string, field: Pick<FieldTypeKeys, 'format' | 'unit'>, now: Date): string | null {
  const format = field.format ?? 'utf8'
  let value: string | null
  if (format === 'utf8' || format === 'text') {
    const t = text.trim()
    value = t === '' ? null : escape(t)
  } else if (format === 'hex') {
    const t = latinInput(text).trim().replace(/^0x/i, '').replace(/\s+/g, '')
    value = /^(?:[0-9A-Fa-f]{2})+$/.test(t) ? `0x${t.toUpperCase()}` : null
  } else {
    const t = latinInput(text).trim().replace(',', '.')
    value = /^-?(?:[0-9]{1,15}(?:\.[0-9]*)?|\.[0-9]+)$/.test(t) ? deviceNumber(Number(t)) : null
  }
  if (value === null) return null
  const out = `${value},${literalTime(now)},mano${field.unit ? `,u=${escape(field.unit)}` : ''}`
  return parseDeviceValue(out) ? out : null
}
