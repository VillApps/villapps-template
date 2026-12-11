import { plainText } from '../../ui/src/relations'
import type { FieldCellProps } from '../../ui/src/field-types'

export default function RelationCell({ value }: FieldCellProps) {
  return <span className="cell-text">{plainText(value)}</span>
}
