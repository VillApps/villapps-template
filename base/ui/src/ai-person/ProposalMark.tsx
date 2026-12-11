import type { Proposal, ReadValue, WriteValue } from '../../../sdk'
import { sameValue } from '../capture/values'
import { useT } from '../i18n/I18n'
import { plainText } from '../relations'

/** What a proposal leaves in the form when it opens: what someone changed afterwards keeps its current value. */
export function startValues(proposal: Proposal, initial: Record<string, WriteValue | undefined>): Record<string, WriteValue | undefined> {
  const changed = new Set(proposal.changed.map((c) => c.field))
  const out = { ...initial }
  for (const [name, value] of Object.entries(proposal.values)) if (!changed.has(name)) out[name] = value as WriteValue
  return out
}

/**
 * The mark of a field the AI proposed, next to its control: it stays as proposed, it was already like that, someone
 * changed it or the person did.
 */
export function ProposalMark({ proposal, field, value, onUse, disabled }: { proposal: Proposal; field: string; value: WriteValue | undefined; onUse: () => void; disabled: boolean }) {
  const t = useT()
  if (!(field in proposal.values)) return null
  const proposed = sameValue(value, proposal.values[field] as WriteValue)
  const changed = proposal.changed.some((c) => c.field === field)
  const same = proposal.same.includes(field)
  if (proposed) return <p className="proposal-mark" data-mark={same ? 'same' : 'proposed'}>{t(same ? 'proposal.field_same' : 'proposal.field')}</p>
  return (
    <p className="proposal-mark" data-mark={changed ? 'changed' : 'corrected'}>
      {changed ? t('proposal.field_changed', { value: shown(proposal.shown_values[field], t) }) : t('proposal.field_corrected')}{' '}
      <button type="button" onClick={onUse} disabled={disabled}>
        {t('proposal.use')}
      </button>
    </p>
  )
}

function shown(value: ReadValue | undefined, t: (key: string) => string): string {
  if (typeof value === 'boolean') return t(value ? 'field.boolean.yes' : 'field.boolean.no')
  return plainText(value) || t('proposal.no_value')
}
