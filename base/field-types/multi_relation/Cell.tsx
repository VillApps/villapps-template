import { plainText } from '../../ui/src/relations'
import type { FieldCellProps } from '../../ui/src/field-types'

export default function MultiRelationCell({ value }: FieldCellProps) {
  return <span className="cell-text">{plainText(value)}</span>
}
