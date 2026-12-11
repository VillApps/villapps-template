import { expiresOf, expiryOf, pointOf, type AtomEntry, type FieldRule, type JoinColumn, type Near, type PendingDeclaration, type ScreenDefinition } from '../sdk'

// The screen pieces (contract v1, `screen-pieces` capability) of the fake engine: pure computations over its tables.

type Row = Record<string, unknown> & { id: number }
export type FakeCondition = { field: string; op: string; value?: unknown; value2?: unknown }

/** `validity` of a date that expires, with the caller's day. */
export function matchesValidity(field: FieldRule | undefined, value: unknown, wanted: unknown, today: string): boolean {
  const state = expiryOf(value, expiresOf(field), today)?.state
  if (!state) return false
  return wanted === 'attention' ? state !== 'valid' : state === wanted
}

/** Meters between two points (haversine over a sphere of 6371000 m, as the contract says). */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The rows by proximity: those within the radius, the nearest first and those with no place at the end. */
export function nearRows(rows: Row[], near: Near): { rows: Row[]; distances: Record<string, number> } {
  const distances: Record<string, number> = {}
  for (const row of rows) {
    const point = pointOf(row[near.field])
    if (point) distances[String(row.id)] = metresBetween(near, point)
  }
  const limit = near.radius ? near.radius.value * (near.radius.unit === 'mi' ? 1609.344 : 1000) : null
  const kept = limit === null ? [...rows] : rows.filter((r) => (distances[String(r.id)] ?? Infinity) <= limit)
  kept.sort((a, b) => (distances[String(a.id)] ?? Infinity) - (distances[String(b.id)] ?? Infinity) || b.id - a.id)
  return { rows: kept, distances: Object.fromEntries(kept.filter((r) => String(r.id) in distances).map((r) => [String(r.id), distances[String(r.id)]!])) }
}

export interface FakeJoin {
  column: JoinColumn
  /** The fields that must be visible for the column to appear. */
  needs: string[]
  valueOf: (row: Row) => unknown
}

/** The columns that a screen brings from related records. */
export function joinsOf(screen: ScreenDefinition, screens: Map<string, AtomEntry>, tables: Record<string, Row[]>): FakeJoin[] {
  const out: FakeJoin[] = []
  for (const join of screen.joins ?? []) {
    const via = (screen.fields ?? []).find((f) => f.name === join.via)
    const entry = via?.relation ? screens.get(via.relation.screen) : undefined
    const target = entry?.definition as unknown as ScreenDefinition | undefined
    if (!via || !target || !entry) continue
    for (const c of join.columns) {
      const field = (target.fields ?? []).find((f) => f.name === c.field)
      const label = c.label ?? field?.label ?? c.field
      out.push({
        column: { name: c.name, label: typeof label === 'string' ? label : (label.en ?? Object.values(label)[0]!), type: (field?.type ?? 'integer') as JoinColumn['type'], via: join.via, screen: entry.id, field: c.field },
        needs: [`field:${screen.id}.${join.via}`, entry.ref, `field:${entry.id}.${c.field}`],
        valueOf: (row) => {
          const related = (tables[target.table!] ?? []).find((r) => r.id === row[join.via])
          return related?.[c.field] ?? null
        },
      })
    }
  }
  return out
}

/** The condition with which the list opens from its pending count. */
export function pendingFilter(pending: PendingDeclaration): FakeCondition[] {
  if (pending.due) return [{ field: pending.field, op: 'validity', value: 'attention' }]
  if (pending.greater_than !== undefined) return [{ field: pending.field, op: 'gt', value: pending.greater_than }]
  if (pending.less_than !== undefined) return [{ field: pending.field, op: 'lt', value: pending.less_than }]
  return [{ field: pending.field, op: 'eq', value: pending.equals }]
}
