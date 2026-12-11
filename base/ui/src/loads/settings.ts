import type { LoadSettings } from '../../../sdk'

// This machine's settings as a person edits them (all text; empty = what the load says) and as the engine saves them
// (only what is corrected).

export interface ColumnDraft {
  from: string
  formats: string
  decimal: string
  thousands: string
  yes: string
  no: string
}

export interface SettingsDraft {
  file_pattern: string
  sheet: string
  sheetBy: 'name' | 'position'
  header_row: string
  delimiter: string
  encoding: string
  decimal: string
  thousands: string
  parentheses_negative: string
  trailing_sign: string
  percent: string
  yes: string
  no: string
  columns: Record<string, ColumnDraft>
}

/** How the tab is named in a text box. */
export const TAB = '\\t'

const words = (list: string[] | undefined) => (list ?? []).join('; ')
const listOf = (text: string) => text.split(';').map((w) => w.trim()).filter(Boolean)
const flag = (value: boolean | undefined) => (value === undefined ? '' : String(value))

type Num = NonNullable<NonNullable<LoadSettings['format']>['number']>
type Bool = NonNullable<NonNullable<LoadSettings['format']>['boolean']>
/** "No thousands separator" is a value (the empty text), different from saying nothing. */
export const NO_THOUSANDS = 'none'

export function draftOf(s: LoadSettings): SettingsDraft {
  const n: Num = s.format?.number ?? {}
  const b: Bool = s.format?.boolean ?? {}
  const sheet = s.source?.sheet
  return {
    file_pattern: s.source?.file_pattern ?? '',
    sheet: sheet === undefined ? '' : String(sheet),
    sheetBy: typeof sheet === 'number' ? 'position' : 'name',
    header_row: s.source?.header_row === undefined ? '' : String(s.source.header_row),
    delimiter: (s.format?.csv?.delimiter ?? '').replace('\t', TAB),
    encoding: s.format?.csv?.encoding ?? '',
    decimal: n.decimal ?? '',
    thousands: n.thousands === '' ? NO_THOUSANDS : (n.thousands ?? ''),
    parentheses_negative: flag(n.parentheses_negative),
    trailing_sign: flag(n.trailing_sign),
    percent: flag(n.percent),
    yes: words(b.true_values),
    no: words(b.false_values),
    columns: Object.fromEntries(Object.entries(s.columns ?? {}).map(([field, c]) => [field, {
      from: c.from ?? '',
      formats: words(c.formats),
      decimal: c.number?.decimal ?? '',
      thousands: c.number?.thousands === '' ? NO_THOUSANDS : (c.number?.thousands ?? ''),
      yes: words(c.boolean?.true_values),
      no: words(c.boolean?.false_values),
    }])),
  }
}

const numberOf = (d: { decimal: string; thousands: string }, rest: Num = {}): Num | undefined => {
  const out: Num = { ...rest }
  if (d.decimal) out.decimal = d.decimal as Num['decimal']
  if (d.thousands) out.thousands = (d.thousands === NO_THOUSANDS ? '' : d.thousands) as Num['thousands']
  return Object.keys(out).length > 0 ? out : undefined
}
const booleanOf = (d: { yes: string; no: string }): Bool | undefined => {
  const out: Bool = {}
  if (listOf(d.yes).length) out.true_values = listOf(d.yes)
  if (listOf(d.no).length) out.false_values = listOf(d.no)
  return Object.keys(out).length > 0 ? out : undefined
}
const compact = <T extends object>(o: T): T | undefined => {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * The settings that are sent: only what was written. `base` carries what the editor does not show (a column's numbers).
 */
export function settingsOf(d: SettingsDraft, base: LoadSettings = {}): LoadSettings {
  const bools: Num = {}
  for (const key of ['parentheses_negative', 'trailing_sign', 'percent'] as const) if (d[key]) bools[key] = d[key] === 'true'
  const columns: NonNullable<LoadSettings['columns']> = {}
  for (const [field, c] of Object.entries(d.columns)) {
    const { decimal: _d, thousands: _t, ...kept } = base.columns?.[field]?.number ?? {}
    const out = compact({ from: c.from.trim() || undefined, formats: listOf(c.formats).length ? listOf(c.formats) : undefined, number: numberOf(c, kept), boolean: booleanOf(c) })
    if (out) columns[field] = out
  }
  return (
    compact({
      source: compact({
        file_pattern: d.file_pattern.trim() || undefined,
        sheet: d.sheet.trim() === '' ? undefined : d.sheetBy === 'position' ? Number(d.sheet) : d.sheet,
        header_row: d.header_row.trim() === '' ? undefined : Number(d.header_row),
      }),
      format: compact({
        csv: compact({ delimiter: d.delimiter === '' ? undefined : d.delimiter.replace(TAB, '\t'), encoding: d.encoding.trim() || undefined }),
        number: numberOf(d, bools),
        boolean: booleanOf(d),
      }),
      columns: compact(columns),
    }) ?? {}
  )
}

/** What is saved plus a proposed format for a column; of its numbers, only what is proposed changes. */
export function withColumn(s: LoadSettings, field: string, patch: NonNullable<LoadSettings['columns']>[string]): LoadSettings {
  const old = s.columns?.[field]
  const number = patch.number ? { number: { ...old?.number, ...patch.number } } : {}
  return { ...s, columns: { ...s.columns, [field]: { ...old, ...patch, ...number } } }
}
