import { useCallback, useState } from 'react'

const KEY = 'villapps.menu.collapsed'

/** Reads the saved choice of the person for this app; storage that is not there or throws means "open". */
export function readCollapsed(app: string, storage: Pick<Storage, 'getItem'> | null = browserStorage()): boolean {
  try {
    return storage?.getItem(`${KEY}.${app}`) === '1'
  } catch (error) {
    console.warn('The menu choice could not be read', error)
    return false
  }
}

function writeCollapsed(app: string, collapsed: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> | null = browserStorage()): void {
  try {
    if (collapsed) storage?.setItem(`${KEY}.${app}`, '1')
    else storage?.removeItem(`${KEY}.${app}`)
  } catch (error) {
    // The choice still holds while the page is open; only its memory across starts is lost.
    console.warn('The menu choice could not be saved', error)
  }
}

function browserStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * Whether the menu is reduced to icons. It is read synchronously in the first render, so the page never
 * paints the open menu before the saved one. Inside another app (a phone) there is no storage nor toggle: always open.
 */
export function useMenuCollapsed(app: string, embedded: boolean): [boolean, () => void] {
  const [saved, setSaved] = useState(() => !embedded && readCollapsed(app))
  const toggle = useCallback(() => {
    writeCollapsed(app, !saved)
    setSaved(!saved)
  }, [app, saved])
  return [saved && !embedded, toggle]
}

/** The initials a rail entry shows when it has no icon: two letters of the name, never an empty gap. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words.slice(0, 2).map((w) => Array.from(w)[0]!) : Array.from(words[0] ?? '').slice(0, 2)
  return letters.join('').toLocaleUpperCase()
}
