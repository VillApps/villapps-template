import { useCallback, useEffect, useState } from 'react'
import { EngineError, type EngineRecord, type FieldRule, type ReadValue, type RelationValue } from '../../sdk'
import { screenOf, useAtomIndex, useChangeVersion, useEngine } from './engine/EngineContext'
import { useSteadyRead } from './engine/useSteadyRead'

export interface RelationOption {
  id: number
  label: string
}

/** The text of a read value, for labels and cells: what the person would see in a text cell. */
export function plainText(value: ReadValue | undefined): string {
  if (value === undefined || value === null) return ''
  if (Array.isArray(value)) return value.map((v) => ('name' in v ? v.name : (v.label ?? `#${v.id}`))).join(', ')
  if (typeof value === 'object') return (value as RelationValue).label ?? `#${(value as RelationValue).id}`
  return String(value)
}

/** The label of a record of a relation's target: its fields to display, joined. */
export function labelOfRecord(record: EngineRecord, display: string[]): string {
  const parts = display.map((column) => plainText(record[column])).filter((text) => text !== '')
  return parts.length > 0 ? parts.join(' · ') : `#${record.id}`
}

/**
 * Records of a relation's target to choose one from: the first 50 that match `search` (with the search declared by
 * that screen; if it has none, it is filtered by label here). It only sees what the AI sees, like everything else.
 */
export function useRelationOptions(relation: FieldRule['relation'], search: string): { options: RelationOption[]; loading: boolean; error: EngineError | null } {
  const { client, appId, info, status } = useEngine()
  const index = useAtomIndex()
  const targetEntry = relation ? index.screens.get(relation.screen) : undefined
  const target = screenOf(targetEntry)
  const version = useChangeVersion(target?.table)
  const [state, setState] = useState<{ options: RelationOption[]; loading: boolean; error: EngineError | null }>({ options: [], loading: true, error: null })
  const screenId = relation?.screen
  const display = relation?.display.join(',') ?? ''
  const hasSearch = (target?.list?.search?.length ?? 0) > 0
  // An app may list fewer per page than what is asked for here.
  const limit = Math.min(hasSearch ? 50 : 200, status?.list_max_limit ?? Infinity)

  // What is typed is requested 200 ms after the last keystroke.
  const [asked, setAsked] = useState(search)
  useEffect(() => {
    const timer = setTimeout(() => setAsked(search), search ? 200 : 0)
    return () => clearTimeout(timer)
  }, [search])

  const read = useCallback(
    async (alive: () => boolean) => {
      if (!screenId) return
      try {
        const page = await client.listRecords(appId, screenId, { search: hasSearch && asked ? asked : undefined, limit })
        if (!alive()) return
        const cols = display.split(',').filter(Boolean)
        let options = page.records.map((record) => ({ id: record.id, label: labelOfRecord(record, cols) }))
        if (!hasSearch && asked) {
          const needle = asked.toLowerCase()
          options = options.filter((o) => o.label.toLowerCase().includes(needle) || `#${o.id}` === asked.trim())
        }
        setState({ options: options.slice(0, 50), loading: false, error: null })
      } catch (error) {
        if (!alive()) return
        setState({ options: [], loading: false, error: error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)) })
      }
    },
    [client, appId, screenId, display, hasSearch, asked, limit],
  )
  // Change notices of the target table do not stack reads: one at a time and at most one every `min_refetch_ms`.
  useSteadyRead(screenId ? read : null, version, info?.limits.min_refetch_ms ?? 250)

  return state
}
