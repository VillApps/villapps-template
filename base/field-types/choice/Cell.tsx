import type { FieldCellProps } from '../../ui/src/field-types'

export default function ChoiceCell({ value }: FieldCellProps) {
  return <span className="cell-choice">{typeof value === 'string' ? value : ''}</span>
}
