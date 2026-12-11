import { useEffect, useRef, useState } from 'react'
import { EngineError, type EngineRecord } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'

/** How many reads go at once over the bridge. */
const AT_ONCE = 6

/** What was read for each record: `null` means it is gone or may not be seen. */
type Known = ReadonlyMap<number, EngineRecord | null>

export interface ChosenRecords {
  /** The chosen ones that can be read and their values; `null` until the first complete read. */
  selection: { ids: number[]; records: EngineRecord[] } | null
  error: EngineError | null
}

/**
 * The chosen records of a hosted panel, read by the page one by one. `version` re-reads them. When the chosen ones
 * change, those already known show right away; one the engine denies (403) or does not find (404) is left out.
 */
export function useChosenRecords(screen: string, ids: readonly number[], version: string): ChosenRecords {
  const { client, appId } = useEngine()
  const [known, setKnown] = useState<Known | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const key = ids.join(',')
  const current = useRef(key)
  current.current = key
  const asked = useRef(0)
  const applied = useRef(0)

  useEffect(() => {
    const mine = ++asked.current
    const wanted = key === '' ? [] : key.split(',').map(Number)
    // A read that arrives after a newer one, or after a different set of chosen ones, does not count.
    const stale = () => current.current !== key || mine < applied.current
    const read = async (): Promise<Known> => {
      const found = new Map<number, EngineRecord | null>()
      const queue = [...wanted]
      const worker = async () => {
        for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
          try {
            found.set(id, (await client.getRecord(appId, screen, id)).record)
          } catch (e) {
            if (!(e instanceof EngineError) || (e.status !== 403 && e.status !== 404)) throw e
            found.set(id, null)
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(AT_ONCE, wanted.length) }, worker))
      return found
    }
    read().then(
      (found) => {
        if (stale()) return
        applied.current = mine
        setKnown(found)
        setError(null)
      },
      (e) => {
        if (stale()) return
        setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
      },
    )
  }, [client, appId, screen, key, version])

  const readable = known ? ids.filter((id) => known.get(id) !== null) : []
  return { selection: known && { ids: readable, records: readable.flatMap((id) => known.get(id) ?? []) }, error }
}
