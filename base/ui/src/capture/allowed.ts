import type { AtomEntry } from '../../../sdk'
import { screenOf } from '../engine/EngineContext'
import { usable } from '../shell/menu'

/** Can the page's user do this action on this screen? What the screen offers, minus what was denied to them. */
export function may(entry: AtomEntry | undefined, action: 'create' | 'edit' | 'delete'): boolean {
  const screen = screenOf(entry)
  if (!entry || !screen || !usable(entry)) return false
  return (screen.allows ?? ['create', 'edit', 'delete']).includes(action) && !((entry.denied ?? []) as string[]).includes(`action:${entry.id}.${action}`)
}
