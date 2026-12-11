import type { EmptyProps } from './types'
import './empty.css'

/**
 * What a screen shows when it has nothing yet: the title and, if given, the action. It has no live-region role: it is
 * there when the screen opens (a live region is only read when it changes) and an action inside one is noise.
 */
export function Empty({ title, action }: EmptyProps) {
  return (
    <div className="empty empty-piece">
      <p>{title}</p>
      {action}
    </div>
  )
}
