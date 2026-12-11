import { useT } from '../../ui/src/i18n/I18n'
import type { FieldCellProps } from '../../ui/src/field-types'

export default function BooleanCell({ value }: FieldCellProps) {
  const t = useT()
  if (value === null || value === undefined) return null
  return <span className={value === true ? 'cell-yes' : 'cell-no'}>{value === true ? t('field.boolean.yes') : t('field.boolean.no')}</span>
}
