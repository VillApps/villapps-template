import { useT } from '../i18n/I18n'
import { PanelButton } from '../permissions/PanelButton'
import { usePendingUndo } from './useAiCalls'

/**
 * What the AI asked to undo: the person sees it and decides on the engine's screen, which is where the button takes
 * them.
 */
export function UndoNotice() {
  const pending = usePendingUndo()
  const t = useT()
  if (pending.size === 0) return null
  return (
    <section className="banner banner-warn undo-requests" role="status" aria-label={t('undo.request.title')}>
      <strong>{t(pending.size === 1 ? 'undo.request.one' : 'undo.request.other', { n: pending.size })}</strong>
      <ul>
        {[...pending.values()].map((request) => (
          <li key={request.id} data-call={request.call}>
            {request.note ? <span className="ai-note">{t('undo.request.note', { note: request.note })}</span> : null}{' '}
            <PanelButton panel="undo" args={{ focus: request.call }}>
              {t('undo.request.review')}
            </PanelButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
