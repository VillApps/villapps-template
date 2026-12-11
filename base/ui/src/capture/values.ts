import type { BaseFieldType, ErrorDetail, FieldRule, FileEntry, FileValue, ReadValue, RelationValue, WriteValue, WriteValues } from '../../../sdk'
import { EngineError, isFileFieldType, keepFiles, latinInput } from '../../../sdk'

/** What is edited in the form: values already in writing form, by field name. */
export type FormValues = Record<string, WriteValue | undefined>

export type BaseOf = (field: FieldRule) => BaseFieldType

/** A value read → the form's value (relations become ids). */
export function readToForm(base: BaseFieldType, value: ReadValue | undefined): WriteValue | undefined {
  if (value === undefined || value === null) return undefined
  if (base === 'relation') return typeof value === 'object' && !Array.isArray(value) ? (value as RelationValue).id : undefined
  if (base === 'multi_relation') return Array.isArray(value) ? (value as RelationValue[]).map((v) => v.id) : []
  if (isFileFieldType(base)) return Array.isArray(value) ? keepFiles(value as FileValue[]) : []
  if (typeof value === 'object') return undefined
  return value
}

/** Starting values: the record's when editing; when creating, the default value each field declares. */
export function initialValues(fields: FieldRule[], baseOf: BaseOf, record?: Record<string, ReadValue | undefined>): FormValues {
  const values: FormValues = {}
  for (const field of fields) {
    values[field.name] = record ? readToForm(baseOf(field), record[field.name]) : (field.default as WriteValue | undefined)
  }
  return values
}

export function isEmpty(value: WriteValue | undefined): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
}

function normalize(value: WriteValue | undefined): string {
  if (isEmpty(value)) return ''
  if (Array.isArray(value)) {
    // Files go in their order; a multi-valued relation is a set.
    if (typeof value[0] === 'object') return JSON.stringify((value as FileEntry[]).map((e) => ('file' in e ? ['file', e.file] : ['upload', e.upload])))
    return [...(value as number[])].sort((a, b) => a - b).join(',')
  }
  return String(value)
}

export function sameValue(a: WriteValue | undefined, b: WriteValue | undefined): boolean {
  return normalize(a) === normalize(b)
}

/**
 * The form's value → the one sent to the engine. A number that cannot be read is sent as is: the engine
 * rejects it with the field and the rule (the template does not repeat the schema's rules).
 */
export function toWriteValue(base: BaseFieldType, value: WriteValue | undefined): WriteValue {
  if (isEmpty(value)) return base === 'multi_relation' || isFileFieldType(base) ? [] : null
  if (base === 'integer' && typeof value === 'string' && /^\s*-?\d+\s*$/.test(value)) return Number(value)
  if (typeof value === 'string' && (base === 'decimal' || base === 'integer')) return value.trim()
  if (typeof value === 'string' && base === 'currency') return latinInput(value).trim()
  return value as WriteValue
}

/**
 * What is sent on save. Create: only the fields with a value (the rest take their default value in the engine).
 * Edit: only the fields that changed; emptying one sends `null`.
 */
export function buildWriteValues(mode: 'create' | 'edit', fields: FieldRule[], baseOf: BaseOf, values: FormValues, initial: FormValues): WriteValues {
  const out: WriteValues = {}
  for (const field of fields) {
    const value = values[field.name]
    if (mode === 'create') {
      if (!isEmpty(value)) out[field.name] = toWriteValue(baseOf(field), value)
    } else if (!sameValue(value, initial[field.name])) {
      out[field.name] = toWriteValue(baseOf(field), value)
    }
  }
  return out
}

export interface MappedErrors {
  /** The problems of each form field, to place them next to the field. */
  byField: Map<string, ErrorDetail[]>
  /** What does not belong to a field (or to a field the form does not have). */
  general: ErrorDetail[]
}

export function mapErrors(error: EngineError, fieldNames: Set<string>): MappedErrors {
  const byField = new Map<string, ErrorDetail[]>()
  const general: ErrorDetail[] = []
  for (const detail of error.details) {
    if (detail.field && fieldNames.has(detail.field)) {
      byField.set(detail.field, [...(byField.get(detail.field) ?? []), detail])
    } else general.push(detail)
  }
  return { byField, general }
}
