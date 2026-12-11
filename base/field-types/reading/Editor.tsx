import type { FieldEditorProps } from '../../ui/src/field-types'
import { readingText } from '../../ui/src/fields/texts'
import { useI18n } from '../../ui/src/i18n/I18n'

/** On a computer a reading is only shown; the phone measures it. */
export default function ReadingView({ field, value, inputId, describedBy }: FieldEditorProps) {
  const { language, t } = useI18n()
  return (
    <output className="reading-view" id={inputId} aria-describedby={describedBy}>
      {typeof value === 'string' && value !== '' ? <bdi>{readingText(value, field.measure, language, t)}</bdi> : <span className="muted">{t('field.reading.none')}</span>}
    </output>
  )
}
