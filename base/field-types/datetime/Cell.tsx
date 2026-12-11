import { useI18n } from '../../ui/src/i18n/I18n'
import type { FieldCellProps } from '../../ui/src/field-types'

export default function DatetimeCell({ value }: FieldCellProps) {
  const { language } = useI18n()
  if (typeof value !== 'string' || value === '') return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return <span>{value}</span>
  return <time dateTime={value}>{new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date)}</time>
}
