import type { LiveKind } from '../../../sdk'
import { useT } from '../i18n/I18n'

/** The mark of the field that asks for a live capture; `id`, so that its control can name it. */
export function LiveMark({ id, kind }: { id: string; kind: LiveKind }) {
  const t = useT()
  return (
    <p className="proposal-mark" id={id} data-live-mark={kind}>
      {t('live.field', { what: t(`live.kind.${kind}`) })}
    </p>
  )
}

// The button that captures (take, record, use where I am) before the control where one types or chooses; never the
// buttons of a file that is already there.
const CAPTURES = ['.file-editor > .file-actions > button:not(:disabled)', '.location-editor > button:not(:disabled)', 'input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)']

/** Puts the focus on what the field captures, as soon as its editor (which loads separately) is drawn. Returns how to stop waiting for it. */
export function focusControl(box: HTMLElement): () => void {
  const focus = (): boolean => {
    const control = CAPTURES.map((selector) => box.querySelector<HTMLElement>(selector)).find((found) => found !== null)
    control?.focus()
    return control !== undefined
  }
  if (focus()) return () => {}
  const watch = new MutationObserver(() => {
    // The person is already on another control of the form: the focus is not taken away.
    if (box.closest('form')?.contains(document.activeElement) || focus()) watch.disconnect()
  })
  watch.observe(box, { childList: true, subtree: true })
  return () => watch.disconnect()
}
