import { useCallback, useEffect, useState } from 'react'
import type { Production } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { hasCapability, useEngineRead } from '../engine/useEngineRead'

/**
 * The app's mode (in works or in production), the files that differ from its snapshot and the request to go back to works
 * that awaits the person. It is read again when the engine signals that the atoms changed (a request made or
 * decided signals it) and when the person returns to this page, because a file that changes in production does not
 * change the atoms. `null` if the engine does not offer it or the caller is a guest.
 */
export function useProduction(): Production | null {
  const { client, appId, info, atoms, loading } = useEngine()
  const offered = hasCapability(info, 'production') && !loading
  const [returns, setReturns] = useState(0)
  useEffect(() => {
    if (!offered) return
    const onFocus = () => setReturns((n) => n + 1)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [offered])
  const read = useCallback(() => client.getProduction(appId), [client, appId])
  // What changes with each re-read of the atoms is the list itself.
  const [version, setVersion] = useState(0)
  useEffect(() => setVersion((n) => n + 1), [atoms])
  return useEngineRead(offered ? read : null, `${version}:${returns}`).value
}
