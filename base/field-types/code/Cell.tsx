import type { FieldCellProps } from '../../ui/src/field-types'

export default function CodeCell({ value }: FieldCellProps) {
  return (
    <span className="cell-code" dir="ltr">
      {typeof value === 'string' ? value : ''}
    </span>
  )
}
