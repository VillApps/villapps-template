import type { FieldCellProps } from '../../ui/src/field-types'
import { deviceText } from '../../ui/src/fields/texts'
import { useI18n } from '../../ui/src/i18n/I18n'

export default function DeviceCell({ value }: FieldCellProps) {
  const { language, t } = useI18n()
  return <bdi className="cell-code">{typeof value === 'string' ? deviceText(value, language, t, false) : ''}</bdi>
}
