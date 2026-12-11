import { useMemo } from 'react'
import type { AtomEntry, RecordKeeping } from '../../../sdk'
import { useAtomIndex, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { canAddCorrection, correctionScreens } from './correctionScreens'

/**
 * Why this record is no longer edited: since when it is frozen, until when it is kept and how it is corrected. `entry`
 * is the atom of its screen and `keeping`, what the engine sent along with the record.
 */
export function FrozenNotice({ entry, keeping }: { entry: AtomEntry; keeping: RecordKeeping }) {
  const { grants } = useEngine()
  const index = useAtomIndex()
  const { language } = useI18n()
  const t = useT()
  const correct = useMemo(() => {
    const targets = correctionScreens(index, entry, grants.isFieldDenied)
    if (targets.length === 0) return 'keeping.frozen.no_screen'
    return targets.some((target) => canAddCorrection(target, grants)) ? 'keeping.frozen.correct' : 'keeping.frozen.no_permission'
  }, [index, entry, grants])
  const when = (at: string) => new Date(at).toLocaleString(language)
  return (
    <div className="banner banner-warn frozen-notice" role="note" data-frozen="true">
      <strong>{t('keeping.frozen.title')}</strong>
      {keeping.frozen_at ? <p>{t('keeping.frozen.since', { at: when(keeping.frozen_at) })}</p> : null}
      <p>{keeping.retain_until ? t('keeping.frozen.until', { until: when(keeping.retain_until) }) : t('keeping.frozen.forever')}</p>
      <p>{t(correct)}</p>
    </div>
  )
}
