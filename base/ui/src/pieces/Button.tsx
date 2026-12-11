import type { ButtonProps } from './types'

/**
 * A button with the base's look. Normal has no class; `primary` and `danger` use the classes of `styles.css` (the view
 * sweep counts `button.primary`). `type` defaults to `button` so it never submits a form by accident.
 */
export function Button({ kind, type = 'button', children, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} className={kind}>
      {children}
    </button>
  )
}
