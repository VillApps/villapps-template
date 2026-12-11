import { useMemo, type ReactNode } from 'react'
import { expiresOf, type EngineRecord, type Expires, type FieldRule, type JoinColumn, type ScreenDefinition } from '../../../sdk'
import { fieldTypeOf, screenOf, useAtomIndex } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { FieldCell } from '../registry'
import { Expiry } from './Expiry'

/** A field's base type by its name: its own, or that of its `field-type` atom. */
export function useBaseName(): (field: { type: string }) => string {
  const index = useAtomIndex()
  return useMemo(() => (field) => (field.type.includes('.') ? (fieldTypeOf(index.fieldTypes.get(field.type))?.base ?? field.type) : field.type), [index])
}

/** The screen with each field's validity in view, also the one its `field-type` atom brings. */
export function useScreenWithExpiry(screen: ScreenDefinition): ScreenDefinition {
  const index = useAtomIndex()
  return useMemo(() => {
    let found = false
    const fields = screen.fields?.map((field) => {
      const expires = field.type.includes('.') ? (fieldTypeOf(index.fieldTypes.get(field.type)) as { expires?: Expires } | null)?.expires : undefined
      if (!expires) return field
      found = true
      return { ...field, expires } as FieldRule
    })
    return found ? { ...screen, fields } : screen
  }, [screen, index])
}

/** Does this screen's read depend on the caller's day? */
export const dependsOnToday = (screen: ScreenDefinition): boolean => (screen.fields ?? []).some((f) => expiresOf(f) !== undefined)

/** The columns brought from related records, as read-only fields with their label and the type of the field they bring. */
export function useJoinFields(joins: JoinColumn[] | undefined): FieldRule[] {
  const index = useAtomIndex()
  return useMemo(
    () =>
      (joins ?? []).map((join) => {
        const source = screenOf(index.screens.get(join.screen))?.fields?.find((f) => f.name === join.field)
        return { name: join.name, label: join.label, type: join.type, options: source?.options, decimals: source?.decimals }
      }),
    [joins, index],
  )
}

/** How each column of a list is named and drawn (own fields, the engine's and brought ones). */
export function useColumns(screen: ScreenDefinition, joins: FieldRule[], today: string) {
  const { text, language } = useI18n()
  const t = useT()
  const fieldByName = useMemo(() => new Map([...(screen.fields ?? []), ...joins].map((f) => [f.name, f])), [screen.fields, joins])
  const wrap = useMemo(() => new Set(screen.list?.wrap ?? []), [screen.list?.wrap])
  const index = useAtomIndex()
  // The label of a brought column: the one the screen declares or, failing that, the brought field's (if its screen is visible).
  const declared = useMemo(
    () =>
      new Map(
        (screen.joins ?? []).flatMap((j) => {
          const to = screen.fields?.find((f) => f.name === j.via)?.relation?.screen
          const source = to ? screenOf(index.screens.get(to)) : null
          return j.columns.map((c) => [c.name, c.label ?? source?.fields?.find((f) => f.name === c.field)?.label] as const)
        }),
      ),
    [screen.joins, screen.fields, index],
  )
  return {
    fieldOf: (column: string): FieldRule | undefined => fieldByName.get(column),
    labelOf: (column: string): string => {
      const field = fieldByName.get(column)
      if (field) return text(field.label)
      // A brought column that the engine does not send (the user is denied it) is named by what the screen declares.
      return declared.has(column) ? text(declared.get(column)) || column : t(`column.${column}`)
    },
    /** The label of a reserved column, or `null` if the viewer has none in view. */
    withheldLabelOf: (column: string): string | null => text(fieldByName.get(column)?.label ?? declared.get(column)) || null,
    wraps: (column: string): boolean => wrap.has(column),
    renderCell: (record: EngineRecord, column: string): ReactNode => {
      const value = record[column]
      const field = fieldByName.get(column)
      if (field)
        return (
          <>
            <FieldCell field={field} value={value} record={record} />
            <Expiry field={field} value={value} today={today} />
          </>
        )
      if (column === 'created_at' || column === 'updated_at') return <time dateTime={String(value)}>{new Date(String(value)).toLocaleString(language)}</time>
      return <>{value === null || value === undefined ? '' : String(value)}</>
    },
  }
}
