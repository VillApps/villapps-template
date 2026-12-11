import { PanelButton } from './PanelButton'
import { useT } from '../i18n/I18n'

/**
 * A field the engine does not let the AI or the page see. It is shown as withheld, never as empty: with its title and,
 * for a record that already exists, a control that asks the engine to open its full-record screen, where the person
 * does see it and changes it.
 */
export function WithheldField(props: { name: string; title: string; screenId: string; recordId?: number }) {
  const t = useT()
  return (
    <div className="field withheld" data-field={props.name} data-withheld="true">
      <div className="field-label">{props.title}</div>
      <p className="withheld-text" role="note">
        {t(props.recordId === undefined ? 'withheld.field.new' : 'withheld.field')}
      </p>
      {props.recordId === undefined ? null : (
        <PanelButton panel="record" args={{ screen: props.screenId, record: props.recordId }}>
          {t('withheld.open')}
        </PanelButton>
      )}
    </div>
  )
}

/**
 * The columns (and totals) of a list that the engine does not send to the caller, by their label. One that has none
 * that whoever is looking can see goes as "otros datos": its technical name is not shown to them.
 */
export function WithheldColumns({ titles }: { titles: Array<string | null> }) {
  const t = useT()
  if (titles.length === 0) return null
  return (
    <p className="banner banner-warn withheld-columns" role="note">
      <strong>{t('withheld.columns')}</strong> {[...new Set(titles.map((title) => title ?? t('withheld.columns.other')))].join(', ')}
    </p>
  )
}
