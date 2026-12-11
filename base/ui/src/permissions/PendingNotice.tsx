import type { PendingChange } from '../../../sdk'
import { useT } from '../i18n/I18n'
import { usePendingChanges } from './hooks'
import { useAtomLabels } from './labels'
import { PanelButton } from './PanelButton'

/**
 * The notice of what the AI removed from a file and has data: it says in words how much is lost and that there is
 * already a copy, and with a button it asks the engine for its confirmation screen, where the person decides. It only
 * exists while the engine lists it: when confirmed, rejected or the field returns to the file, it disappears on its
 * own.
 */
export function PendingNotice() {
  const changes = usePendingChanges()
  const t = useT()
  if (changes.length === 0) return null
  return (
    <section className="banner banner-warn pending-changes" role="status" aria-label={t('pending.title')}>
      <strong>{t('pending.title')}</strong>
      <ul>
        {changes.map((change) => (
          <PendingLine key={change.id} change={change} />
        ))}
      </ul>
    </section>
  )
}

function PendingLine({ change }: { change: PendingChange }) {
  const t = useT()
  const labels = useAtomLabels()
  const [kind, id = ''] = change.atom.split(':') as [string, string]
  const parts = id.split('.')
  const screen = labels.screenTitle(`${parts[0]}.${parts[1]}`)
  // Freezing what is already in that state removes nothing: what is lost is the ability to edit it.
  if (change.change === 'freeze_existing') {
    const records = t(change.rows_affected === 1 ? 'pending.records.one' : 'pending.records.other', { n: change.rows_affected })
    return (
      <li data-pending={change.id} data-change={change.change} data-counts-withheld={change.counts_withheld ? 'true' : undefined}>
        <span>{change.counts_withheld ? t('pending.freeze_existing_withheld', { screen }) : t('pending.freeze_existing', { screen, records })}</span>{' '}
        <PanelButton panel="pending-changes" args={{ focus: change.id }}>
          {t('pending.review')}
        </PanelButton>
      </li>
    )
  }
  if (change.counts_withheld) {
    const key = kind === 'field' ? 'pending.withheld_field' : 'pending.withheld_screen'
    return (
      <li data-pending={change.id} data-change={change.change} data-counts-withheld="true">
        <span>{t(key, { field: kind === 'field' ? labels.fieldTitle(`${parts[0]}.${parts[1]}`, parts[2]!) : '', screen })}</span>{' '}
        <PanelButton panel="pending-changes" args={{ focus: change.id }}>
          {t('pending.review')}
        </PanelButton>
      </li>
    )
  }
  const values = t(change.values_lost === 1 ? 'pending.values.one' : 'pending.values.other', { n: change.values_lost })
  const message =
    kind === 'field'
      ? t('pending.remove_field', { field: labels.fieldTitle(`${parts[0]}.${parts[1]}`, parts[2]!), screen, values })
      : t('pending.remove_screen', { screen, values })
  return (
    <li data-pending={change.id} data-change={change.change}>
      <span>{message}</span>{' '}
      <PanelButton panel="pending-changes" args={{ focus: change.id }}>
        {t('pending.review')}
      </PanelButton>
    </li>
  )
}
