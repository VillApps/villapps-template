import type { FieldCellProps } from '../../ui/src/field-types'

export default function DecimalCell({ value }: FieldCellProps) {
  return <span className="cell-number">{typeof value === 'string' || typeof value === 'number' ? String(value) : ''}</span>
}
