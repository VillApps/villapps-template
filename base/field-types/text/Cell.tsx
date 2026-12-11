import type { FieldCellProps } from '../../ui/src/field-types'

export default function TextCell({ value }: FieldCellProps) {
  return <span className="cell-text">{typeof value === 'string' ? value : ''}</span>
}
