import { useI18n } from '../../ui/src/i18n/I18n'
import type { FieldCellProps } from '../../ui/src/field-types'

export default function DateCell({ value }: FieldCellProps) {
  const { language } = useI18n()
  if (typeof value !== 'string' || value === '') return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return <span>{value}</span>
  // Built as a local date: a calendar day does not change with the time zone.
  const text = new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(year, month - 1, day))
  return <time dateTime={value}>{text}</time>
}
