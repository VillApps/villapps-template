import type { FieldCellProps } from '../../ui/src/field-types'
import { useAppCurrency } from '../../ui/src/fields/hooks'
import { currencyText } from '../../ui/src/fields/texts'
import { useI18n } from '../../ui/src/i18n/I18n'

export default function CurrencyCell({ value }: FieldCellProps) {
  const { language } = useI18n()
  const currency = useAppCurrency()
  return (
    <span className="cell-number">
      <bdi>{typeof value === 'string' || typeof value === 'number' ? currencyText(value, currency, language) : ''}</bdi>
    </span>
  )
}
