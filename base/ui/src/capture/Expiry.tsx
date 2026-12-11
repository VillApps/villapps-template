import { expiresOf, expiryOf, type FieldRule } from '../../../sdk'
import { useT } from '../i18n/I18n'

/** The state of an expiring date, with its color: expired or about to expire; a current (or empty) one shows nothing. */
export function Expiry({ field, value, today }: { field: FieldRule; value: unknown; today: string }) {
  const t = useT()
  const found = expiryOf(value, expiresOf(field), today)
  if (!found || found.state === 'valid') return null
  const text = found.state === 'expired' ? t('expiry.expired') : found.days === 0 ? t('expiry.today') : found.days === 1 ? t('expiry.tomorrow') : t('expiry.days', { n: found.days })
  return (
    <span className={`expiry expiry-${found.state}`} data-expiry={found.state}>
      {text}
    </span>
  )
}
