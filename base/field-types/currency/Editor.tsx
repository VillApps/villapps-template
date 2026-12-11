import { latinInput } from '../../sdk'
import type { FieldEditorProps } from '../../ui/src/field-types'
import { useAppCurrency } from '../../ui/src/fields/hooks'
import { currencySymbol } from '../../ui/src/fields/texts'
import { useI18n } from '../../ui/src/i18n/I18n'

// The amount travels as exact text: nothing goes through a floating-point number.
export default function CurrencyEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const { language } = useI18n()
  const currency = useAppCurrency()
  return (
    <div className="currency-editor">
      <span className="currency-symbol muted" aria-hidden="true">
        {currencySymbol(currency, language)}
      </span>
      <input
        className="control"
        id={inputId}
        type="text"
        dir="ltr"
        inputMode="decimal"
        placeholder="0.00"
        autoComplete="off"
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value === undefined || value === null ? '' : String(value)}
        onChange={(e) => onChange(latinInput(e.target.value))}
      />
    </div>
  )
}
