import type { ReactNode } from 'react'
import { hasIcon, Icon } from '../components/Icon'
import { initialsOf } from './menuCollapsed'

/**
 * The icon of a menu entry. An entry with no icon (or an unknown one) keeps today's gap when the menu is open and shows its
 * initials when it is reduced to icons, so the bar never has an empty spot.
 */
export function NavIcon({ name, label }: { name?: string; label: string }) {
  if (hasIcon(name)) return <Icon name={name} />
  return (
    <>
      <Icon />
      <span className="nav-initials" aria-hidden="true">
        {initialsOf(label)}
      </span>
    </>
  )
}

/** The name of an entry: reduced to icons it stays in the page for the screen reader and is hidden from the eye. */
export function NavText({ children }: { children: ReactNode }) {
  return <span className="nav-text">{children}</span>
}
