import type { AtomEntry, CallerGrants, FieldRule, ScreenDefinition } from '../../../sdk'
import { screenOf, type AtomIndex } from '../engine/EngineContext'

/** A screen whose records point to another: where what is no longer edited is corrected. */
export interface CorrectionScreen {
  entry: AtomEntry
  screen: ScreenDefinition
  /** The relation field it points with. */
  field: FieldRule
}

/**
 * The capture screens that whoever uses the page sees and that point with a relation to `target` (also through a
 * former name of it). One that points to itself is not a corrections one, and of each screen its first relation counts.
 */
export function correctionScreens(index: AtomIndex, target: AtomEntry, fieldDenied: (screen: string, field: string) => boolean): CorrectionScreen[] {
  const out: CorrectionScreen[] = []
  const seen = new Set<string>()
  for (const entry of index.screens.values()) {
    if (seen.has(entry.id)) continue
    seen.add(entry.id)
    const screen = screenOf(entry)
    if (!screen || entry.id === target.id || !entry.granted || entry.state === 'unavailable' || screen.view === 'custom') continue
    const field = (screen.fields ?? []).find(
      (f) => f.type === 'relation' && f.relation !== undefined && index.screens.get(f.relation.screen)?.id === target.id && !fieldDenied(entry.id, f.name),
    )
    if (field) out.push({ entry, screen, field })
  }
  return out
}

/** Whether whoever uses the page can add a correction there: the screen allows creating and it was not denied. */
export function canAddCorrection({ entry, screen }: CorrectionScreen, grants: CallerGrants): boolean {
  return (screen.allows ?? ['create', 'edit', 'delete']).includes('create') && !grants.isActionDenied(entry.id, 'create')
}
