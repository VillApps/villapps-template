import { useMemo } from 'react'
import { entries, type EntriesApi } from '../../../sdk'
import { useEngine } from './EngineContext'

/**
 * This app's entries from the internet (atoms `app/entries/<name>.json`), for the code of a custom view:
 * `available()` says for which ones the person using the view can create links, `createLink(id, { record })` creates one and returns
 * its address, and `links` and `revoke` list and revoke them.
 */
export function useEntries(): EntriesApi {
  const { client, appId } = useEngine()
  return useMemo(() => entries(client, appId), [client, appId])
}
