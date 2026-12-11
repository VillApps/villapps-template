import type { FieldCellProps } from '../../ui/src/field-types'

export default function IntegerCell({ value }: FieldCellProps) {
  return <span className="cell-number">{typeof value === 'number' || typeof value === 'string' ? String(value) : ''}</span>
}
