import { useCallback, useEffect, useState } from 'react'
import type { CallerGrants, PanelArguments, PanelName, PendingChange } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'

/** What was granted to the AI (and with it to the page): what can be used and which fields and actions were denied. */
export function useGrants(): CallerGrants {
  return useEngine().grants
}

/** The changes waiting for the person; the list updates itself when the engine announces it. */
export function usePendingChanges(): PendingChange[] {
  return useEngine().pendingChanges
}

/**
 * Asks the engine to open one of its screens (permissions, changes to confirm, full record). The page only asks; the
 * person decides there, and the page cannot grant, confirm or see what was denied on its own.
 * It rejects with the engine's `EngineError` if it could not ask.
 */
export function useOpenPanel(): <P extends PanelName>(panel: P, ...args: {} extends PanelArguments[P] ? [args?: PanelArguments[P]] : [args: PanelArguments[P]]) => Promise<boolean> {
  const { client, appId } = useEngine()
  return useCallback((panel, ...args) => client.openPanel(appId, panel, ...args), [client, appId])
}

/** The group of whoever is looking (`owner`, `admins` or a created one); `null` while it is not known. */
export function useMyGroup(): string | null {
  const { client, appId } = useEngine()
  const [group, setGroup] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    client
      .me(appId)
      .then((me) => !cancelled && setGroup(me.group))
      .catch(() => !cancelled && setGroup(null))
    return () => {
      cancelled = true
    }
  }, [client, appId])
  return group
}
