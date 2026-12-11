import { expiresOf, isFileFieldType, latinInput, type BaseFieldType, type FieldRule } from '../../../sdk'

/** Operators by type, as set by the contract (`filterCondition`). */
export const OPERATORS: Record<BaseFieldType, string[]> = {
  text: ['contains', 'not_contains', 'eq', 'ne', 'empty', 'not_empty'],
  relation: ['contains', 'not_contains', 'eq', 'ne', 'empty', 'not_empty'],
  multi_relation: ['not_empty', 'empty'],
  integer: ['eq', 'ne', 'gt', 'lt', 'between', 'empty', 'not_empty'],
  decimal: ['eq', 'ne', 'gt', 'lt', 'between', 'empty', 'not_empty'],
  date: ['eq', 'gte', 'lte', 'between', 'empty', 'not_empty'],
  datetime: ['eq', 'gte', 'lte', 'between', 'empty', 'not_empty'],
  choice: ['eq', 'ne', 'empty', 'not_empty'],
  boolean: ['eq'],
  currency: ['eq', 'ne', 'gt', 'lt', 'between', 'empty', 'not_empty'],
  code: ['contains', 'not_contains', 'eq', 'ne', 'empty', 'not_empty'],
  nfc: ['contains', 'not_contains', 'eq', 'ne', 'empty', 'not_empty'],
  link: ['contains', 'not_contains', 'eq', 'ne', 'empty', 'not_empty'],
  // No conditions in the contract: they are not offered in the filters.
  location: [],
  reading: [],
  bluetooth: [],
  serial: [],
  file: [],
  photo: [],
  video: [],
  audio: [],
  scan: [],
}

/** A field's operators: those of its type and, on an expiring date, also its validity. */
export const operatorsOf = (field: FieldRule, base: BaseFieldType): string[] => (expiresOf(field) ? [...OPERATORS[base], 'validity'] : OPERATORS[base])

export interface FilterDraft {
  field: string
  op: string
  value: string
  value2: string
}

/** Can the list be filtered by a field of this type? */
export const isFilterable = (base: BaseFieldType) => base !== 'multi_relation' && OPERATORS[base].length > 0

/** Can the list be sorted by a field of this type? */
export const isSortable = (base: BaseFieldType) => base !== 'multi_relation' && base !== 'location' && !isFileFieldType(base)

export const needsValue = (op: string) => op !== 'empty' && op !== 'not_empty'

type Condition = { field: string; op: string; value?: string | number | boolean; value2?: string | number | boolean }

function coerce(base: BaseFieldType, text: string): string | number | boolean {
  if (base === 'boolean') return text === 'true'
  if ((base === 'integer' || base === 'decimal') && text.trim() !== '' && Number.isFinite(Number(text))) return Number(text)
  // An amount with Arabic or Persian digits, as in its editor; it goes as exact text.
  if (base === 'currency') return latinInput(text).trim()
  return text
}

/** A contract condition → the list's filter, to open the list with it as one more filter (the user can remove it). */
export function toDrafts(conditions: ReadonlyArray<{ field: string; op: string; value?: unknown; value2?: unknown }>): FilterDraft[] {
  const text = (value: unknown) => (value === undefined || value === null ? '' : String(value))
  return conditions.map((c) => ({ field: c.field, op: c.op, value: text(c.value), value2: text(c.value2) }))
}

/** The filters the user builds → the contract's filter (all joined with AND). */
export function toFilter(drafts: FilterDraft[], baseOfField: (name: string) => BaseFieldType | undefined): Condition[] {
  const out: Condition[] = []
  for (const draft of drafts) {
    const base = baseOfField(draft.field)
    if (!base) continue
    const condition: Condition = { field: draft.field, op: draft.op }
    if (needsValue(draft.op)) {
      condition.value = coerce(base, draft.value)
      if (draft.op === 'between') condition.value2 = coerce(base, draft.value2)
    }
    out.push(condition)
  }
  return out
}
