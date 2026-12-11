import type { FieldCellProps } from '../../ui/src/field-types'

export default function NfcCell({ value }: FieldCellProps) {
  return (
    <span className="cell-code" dir="ltr">
      {typeof value === 'string' ? value : ''}
    </span>
  )
}
