import { useCallback, useEffect, useRef, useState } from 'react'

const KEY = 'villapps.menu.collapsed'

/**
 * Reads the saved choice of the person for this app. Nothing saved, or storage that is not there or throws, means what the
 * engine remembered of the previous window (`remembered`). What is saved here wins: the page may reload in the same
 * window, which hands over again what the engine knew when it opened.
 */
export function readCollapsed(app: string, storage: Pick<Storage, 'getItem'> | null = browserStorage(), remembered = false): boolean {
  try {
    const saved = storage?.getItem(`${KEY}.${app}`) ?? null
    return saved === null ? remembered : saved === '1'
  } catch (error) {
    console.warn('The menu choice could not be read', error)
    return remembered
  }
}

function writeCollapsed(app: string, collapsed: boolean, storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try {
    storage?.setItem(`${KEY}.${app}`, collapsed ? '1' : '0')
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
 * paints the open menu before the saved one. `engine` is there when the window's own storage does not last: what the engine
 * remembered and, if it can, how to tell it. Inside another app (a phone) there is no storage nor toggle: always open.
 */
export function useMenuCollapsed(app: string, embedded: boolean, engine: { remembered?: boolean; save?: (collapsed: boolean) => Promise<void> } = {}): [boolean, () => void] {
  const [saved, setSaved] = useState(() => !embedded && readCollapsed(app, undefined, engine.remembered))
  const { save } = engine
  const toggled = useRef(false)
  const sending = useRef({ open: 0, crossed: false, last: false })
  const toggle = useCallback(() => {
    toggled.current = true
    writeCollapsed(app, !saved)
    setSaved(!saved)
  }, [app, saved])
  // Each press goes out at once (the window may be closing), and also what was pressed before the engine said it can keep
  // it. Requests that crossed may have arrived in another order: once all are answered, the last choice is sent again.
  useEffect(() => {
    if (!save || !toggled.current) return
    const state = sending.current
    const send = (collapsed: boolean): void => {
      state.last = collapsed
      state.crossed ||= state.open > 0
      state.open += 1
      void save(collapsed)
        .catch((error) => console.warn('The engine could not keep the menu choice', error))
        .finally(() => {
          state.open -= 1
          if (state.open > 0 || !state.crossed) return
          state.crossed = false
          send(state.last)
        })
    }
    send(saved)
  }, [saved, save])
  return [saved && !embedded, toggle]
}

/** The initials a rail entry shows when it has no icon: two letters of the name, never an empty gap. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words.slice(0, 2).map((w) => Array.from(w)[0]!) : Array.from(words[0] ?? '').slice(0, 2)
  return letters.join('').toLocaleUpperCase()
}
