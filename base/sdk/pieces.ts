// Pieces of a capture screen (contract v1, capability `screen-pieces`): what is declared in `screen.json` and the pure
// computations the page does with it (validity, distance, tree, suggested values). No React and no network.
import type { components } from './schema'
import type { EngineRecord, FieldRule, LocalizedText, ReadValue, RelationValue, WriteValue } from './types'

type S = components['schemas']

/** The capability the engine announces in `GET /v1` when it serves these pieces. */
export const PIECES_CAPABILITY = 'screen-pieces'

export type Near = S['near']
export type DetailOf = S['DetailOf']
export type JoinColumn = S['JoinColumn']
export type Home = S['Home']
export type PendingCount = S['PendingCount']
export type HomeAccess = S['HomeAccess']
/** The layout currently in force for a screen, already resolved by the engine. */
export type Layout = S['Layout']
/** A block that can be arranged: its minimum height and whether it can be hidden. */
export type LayoutBlock = S['LayoutBlock']
export type LayoutPart = 'form' | 'list'
/** A block with its box on the 12-column grid. */
export interface PlacedBlock {
  block: string
  x: number
  y: number
  width: number
  height: number
  hidden?: boolean
}
/** What the owner arranges: each part that is sent replaces its own entirely. */
export type LayoutParts = { form?: PlacedBlock[]; list?: PlacedBlock[] }
export type Brand = S['Brand']
export type BrandLogo = S['BrandLogo']

export interface DetailDeclaration {
  screen: string
  by: string
  title?: LocalizedText
}

export interface DeriveRow {
  field: string
  from?: string
  value?: string | number | boolean
}

export interface DeriveDeclaration {
  when: string
  screen: string
  title?: LocalizedText
  fields: DeriveRow[]
}

export interface PendingDeclaration {
  field: string
  equals?: string | number | boolean
  greater_than?: number
  less_than?: number
  due?: true
}

/** A capture sequence: several fields in a row with a single button. */
export interface SequenceDeclaration {
  id: string
  name: LocalizedText
  steps: string[]
  at_end?: 'form' | 'save'
  in_series?: boolean
  keep?: string[]
}

/** What a capture screen can declare besides its fields and its list. */
export interface ScreenPieces {
  details?: DetailDeclaration[]
  details_position?: 'below' | 'right' | 'left'
  joins?: Array<{ via: string; columns: Array<{ name: string; field: string; label?: LocalizedText }> }>
  pending?: PendingDeclaration
  derive?: DeriveDeclaration
  panel?: boolean
  capture?: { sequences?: SequenceDeclaration[]; update?: SequenceDeclaration[] }
  layout?: LayoutParts
}

/** What the list can declare besides its columns. */
export interface ListPieces {
  hierarchy?: string
  wrap?: string[]
}

// — the caller's day —

const pad = (n: number) => String(n).padStart(2, '0')

/** The local day of whoever uses the page (`today` of the contract). */
export const localDay = (date: Date = new Date()): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

// — validity —

export interface Expires {
  notice_days?: number
  reject?: boolean
}

/** What the field declares about its validity, if it is a date that expires. */
export function expiresOf(field: FieldRule | undefined): Expires | undefined {
  return (field as { expires?: Expires } | undefined)?.expires
}

/** The advance notice when the field does not say. */
export const DEFAULT_NOTICE_DAYS = 30

/** The values of the `validity` condition. */
export const VALIDITY_VALUES = ['attention', 'expired', 'expiring', 'valid'] as const

export interface ExpiryState {
  state: 'expired' | 'expiring' | 'valid'
  /** Days remaining; negative if already expired. */
  days: number
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})/
const dayNumber = (text: string): number | null => {
  const m = DAY.exec(text)
  return m ? Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : null
}

/** The state of a date that expires; with no date, none. The very day of expiry is still valid. */
export function expiryOf(value: unknown, expires: Expires | undefined, today: string): ExpiryState | null {
  if (!expires || typeof value !== 'string') return null
  const day = dayNumber(value)
  const now = dayNumber(today)
  if (day === null || now === null) return null
  const days = day - now
  if (days < 0) return { state: 'expired', days }
  return { state: days <= (expires.notice_days ?? DEFAULT_NOTICE_DAYS) ? 'expiring' : 'valid', days }
}

// — near a point —

/** The radii the contract allows requesting. */
export const NEAR_RADII = [1, 2, 5, 10, 25, 50, 100] as const
export type DistanceUnit = 'km' | 'mi'
const METRES_PER_MILE = 1609.344
const MILE_REGIONS = new Set(['US', 'GB', 'LR', 'MM'])

/** Miles where miles are used; otherwise, kilometres. The region comes from the browser language (`en-US`). */
export function distanceUnit(language: string): DistanceUnit {
  const region = /-([A-Z]{2})\b/.exec(language)?.[1]
  return region !== undefined && MILE_REGIONS.has(region) ? 'mi' : 'km'
}

/** A distance in metres as it is read: "350 m", "2.4 km", "0.25 mi". */
export function distanceText(metres: number, unit: DistanceUnit, language: string): string {
  const number = (value: number, digits: number) => new Intl.NumberFormat(language, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
  if (unit === 'mi') {
    const miles = metres / METRES_PER_MILE
    return `${number(miles, miles < 1 ? 2 : miles <= 10 ? 1 : 0)} mi`
  }
  const tens = Math.round(metres / 10) * 10
  if (tens < 1000) return `${number(tens, 0)} m`
  const km = metres / 1000
  return `${number(km, km <= 10 ? 1 : 0)} km`
}

/** The latitude and longitude of a location value (`lat,lng[,accuracy[,instant]]`), or `null` if it is not one. */
export function pointOf(value: unknown): { lat: number; lng: number } | null {
  if (typeof value !== 'string') return null
  const [lat, lng] = value.split(',').slice(0, 2).map((part) => (/^\s*-?\d+(\.\d+)?\s*$/.test(part) ? Number(part) : NaN))
  if (lat === undefined || lng === undefined || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null
  return { lat, lng }
}

// — tree —

export interface TreeRow {
  record: EngineRecord
  level: number
  hasChildren: boolean
}

const parentId = (value: ReadValue | undefined): number | null => {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && !Array.isArray(value)) return (value as RelationValue).id
  return null
}

/**
 * The records of a page in tree order. A record whose parent is not on the page (or is its own parent, or is in a
 * cycle) comes out as a root; the children of a collapsed one do not come out.
 */
export function treeOf(records: EngineRecord[], field: string, collapsed: ReadonlySet<number>): TreeRow[] {
  const ids = new Set(records.map((r) => r.id))
  const children = new Map<number, EngineRecord[]>()
  const roots: EngineRecord[] = []
  for (const record of records) {
    const parent = parentId(record[field] as ReadValue | undefined)
    if (parent === null || parent === record.id || !ids.has(parent)) roots.push(record)
    else children.set(parent, [...(children.get(parent) ?? []), record])
  }
  const out: TreeRow[] = []
  const seen = new Set<number>()
  const walk = (record: EngineRecord, level: number, shown: boolean) => {
    if (seen.has(record.id)) return
    seen.add(record.id)
    const mine = children.get(record.id) ?? []
    if (shown) out.push({ record, level, hasChildren: mine.some((c) => !seen.has(c.id)) })
    for (const child of mine) walk(child, level + 1, shown && !collapsed.has(record.id))
  }
  for (const root of roots) walk(root, 0, true)
  // A cycle hangs from no root: each one left loose comes out as a root.
  for (const record of records) walk(record, 0, true)
  return out
}

// — suggested record —

/** Did this save turn the checkbox on? A creation with it set, or an edit that takes it from off or empty to set. */
export function turnedOn(derive: DeriveDeclaration | undefined, before: EngineRecord | null, saved: EngineRecord): boolean {
  if (!derive) return false
  return saved[derive.when] === true && before?.[derive.when] !== true
}

/**
 * The values with which the suggested form opens. An empty source (or one the caller is not allowed to see) proposes
 * nothing. `baseOf` gives the base type of the target field.
 */
export function derivedValues(derive: DeriveDeclaration, saved: EngineRecord, baseOf: (field: string) => string | undefined): Record<string, WriteValue> {
  const out: Record<string, WriteValue> = {}
  for (const row of derive.fields) {
    const base = baseOf(row.field)
    if (base === undefined) continue
    const value = row.from === undefined ? row.value : (saved[row.from] as ReadValue | undefined)
    if (value === undefined || value === null || value === '') continue
    if (typeof value === 'object') {
      const id = parentId(value as ReadValue)
      if (id !== null) out[row.field] = id
    } else if (base === 'datetime' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      out[row.field] = new Date(`${value}T00:00:00`).toISOString()
    } else out[row.field] = value as WriteValue
  }
  return out
}
