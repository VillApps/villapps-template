import type { ComponentType } from 'react'
import type { FieldRule, ReadValue, WriteValue, EngineRecord } from '../../sdk'

/** What a field type's `Editor.tsx` receives. The form value already comes in write form. */
export interface FieldEditorProps {
  field: FieldRule
  /** The value being edited (`undefined`: untouched and without a default value). */
  value: WriteValue | undefined
  onChange: (value: WriteValue | undefined) => void
  /** The value as the engine read it (with the relation labels), if the record already existed. */
  original?: ReadValue
  disabled?: boolean
  /** The engine rejected this field in the last attempt. */
  invalid?: boolean
  /** The form's screen: with it a type asks the engine for something about this field (reading a device, uploading a file). */
  screenId?: string
  /** The control's id, for the `<label htmlFor>`. */
  inputId: string
  /** Ids of what is said next to the field (its error, what a live capture asks of it), for `aria-describedby`. */
  describedBy?: string
}

/** What a field type's `Cell.tsx` receives, in lists. */
export interface FieldCellProps {
  field: FieldRule
  value: ReadValue | undefined
  record: EngineRecord
}

export type FieldEditorComponent = ComponentType<FieldEditorProps>
export type FieldCellComponent = ComponentType<FieldCellProps>
