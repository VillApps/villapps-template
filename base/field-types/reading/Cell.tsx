import type { FieldCellProps } from '../../ui/src/field-types'
import { readingText } from '../../ui/src/fields/texts'
import { useI18n } from '../../ui/src/i18n/I18n'

export default function ReadingCell({ field, value }: FieldCellProps) {
  const { language, t } = useI18n()
  return <bdi>{typeof value === 'string' ? readingText(value, field.measure, language, t) : ''}</bdi>
}
