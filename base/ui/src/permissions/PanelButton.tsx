import { useState, type ReactNode } from 'react'
import { EngineError, type PanelArguments, type PanelName } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useOpenPanel } from './hooks'
import { useT } from '../i18n/I18n'

type Props<P extends PanelName> = {
  panel: P
  args?: PanelArguments[P]
  className?: string
  /** The name the menu shows as a tooltip when it is reduced to icons. */
  tip?: string
  children: ReactNode
}

/**
 * A button that asks the engine to open one of its screens. The person decides there; the button reads nothing of that
 * screen. If the engine could not open it, or answered that it did not (`opened: false`), the button says so next to
 * itself; on the menu reduced to icons the notice floats beside the bar (styles.css), where it can be read. Inside another
 * app (a phone) there are no engine screens to open and the button does not appear.
 */
export function PanelButton<P extends PanelName>({ panel, args, className, tip, children }: Props<P>) {
  const { embedded } = useEngine()
  const open = useOpenPanel()
  const t = useT()
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const click = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const opened = await (open as (panel: P, args?: PanelArguments[P]) => Promise<boolean>)(panel, args)
      // Without a screen and without an error the person would see nothing at all: it is said like a failure.
      if (!opened) setFailure(t('panel.failed'))
    } catch (error) {
      const message = error instanceof EngineError ? error.message : String(error)
      setFailure(`${t('panel.failed')} ${message}`)
    } finally {
      setBusy(false)
    }
  }
  if (embedded) return null
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={click} data-panel={panel} data-tip={tip}>
        {children}
      </button>
      {failure ? (
        <span className="panel-failure" role="alert">
          {failure}
        </span>
      ) : null}
    </>
  )
}
