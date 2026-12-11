import { EngineError } from './errors'
import type { AppStatus, AtomEntry, AtomRef, ErrorDetail, PendingChange } from './types'

export type ScreenAction = 'view' | 'create' | 'edit' | 'delete' | 'export'

/**
 * What was granted to the caller, as the engine atoms state it (`granted` and `denied`). The page acts with what the AI
 * has and never with more: this only serves to avoid offering what the engine will deny. The engine always decides; a
 * screen that offers something denied receives `403 permission_denied` and says so.
 */
export interface CallerGrants {
  /** Everything denied inside the screens (fields and actions), by full reference. */
  readonly denied: ReadonlySet<string>
  /** Can this atom (screen, query, tool…) be used? An id the engine does not list is not granted. */
  isGranted(atomId: string): boolean
  /** The fields of that screen the engine does not let the caller see, by name. */
  deniedFields(screenId: string): string[]
  isFieldDenied(screenId: string, field: string): boolean
  /** Was this screen action denied? (A denied `view` means the whole screen.) */
  isActionDenied(screenId: string, action: ScreenAction): boolean
}

export function grantsOf(atoms: AtomEntry[]): CallerGrants {
  const granted = new Map<string, boolean>()
  const denied = new Set<string>()
  for (const atom of atoms) {
    granted.set(atom.id, atom.granted)
    for (const ref of atom.denied ?? []) denied.add(ref)
  }
  const deniedFields = (screenId: string): string[] => {
    const prefix = `field:${screenId}.`
    return [...denied].filter((ref) => ref.startsWith(prefix)).map((ref) => ref.slice(prefix.length))
  }
  return {
    denied,
    isGranted: (atomId) => granted.get(atomId) === true,
    deniedFields,
    isFieldDenied: (screenId, field) => denied.has(`field:${screenId}.${field}`),
    isActionDenied: (screenId, action) => denied.has(`action:${screenId}.${action}`) || (action === 'view' && granted.get(screenId) === false),
  }
}

/** The changes that really await the person (those already confirmed or rejected do not count). */
export function pendingOf(status: Pick<AppStatus, 'pending_changes'> | null | undefined): PendingChange[] {
  return (status?.pending_changes ?? []).filter((change) => change.status === 'pending')
}

export function isPermissionDenied(error: unknown): error is EngineError {
  return error instanceof EngineError && error.code === 'permission_denied'
}

/** Each denial of a `403 permission_denied`: the atom it names (action or field), the rule and the reason. */
export function permissionDenials(error: unknown): Array<ErrorDetail & { atom?: AtomRef }> {
  return isPermissionDenied(error) ? error.details : []
}
