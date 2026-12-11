import type { ButtonHTMLAttributes, Key, ReactNode } from 'react'

// The ready-made pieces of `@villapps/base` (button, chip, steps, long list, empty screen). Their props are a contract
// with the apps: a new prop enters optional and none is about looks (size, color, style): the look belongs to the base.
// The CSS classes they use inside are not part of the contract.

/** A button with the base's look: normal by default, `primary` (one per screen) or `danger`. `type` defaults to `button`. */
export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'style'> {
  kind?: 'primary' | 'danger'
  children: ReactNode
}

/**
 * A chip: with none of the optional props it is a label; with `onSelect` it can be picked (`selected` says whether it
 * is) and with `onRemove` it brings its own "remove" button.
 */
export interface ChipProps {
  children: ReactNode
  selected?: boolean
  onSelect?: () => void
  onRemove?: () => void
}

/** One step of `Steps`: its title, what it shows and whether it is complete enough to go on (true if omitted). */
export interface Step {
  title: ReactNode
  content: ReactNode
  canContinue?: boolean
}

/**
 * A task in steps: one step at a time with "step n of N", Back and Next, and Finish on the last one. It keeps which
 * step it is on and what was written in each step when going back.
 */
export interface StepsProps {
  steps: Step[]
  onFinish: () => void
}

/**
 * A list of many rows (thousands) that scrolls smoothly: it only draws the rows in view, and draws one again when its
 * item changes (a new object) or the view gives a new `renderRow`. `rowKey` gives each item a stable key (its id, never
 * its position) and `renderRow` draws one; `label` names the list for whoever reads the screen aloud.
 */
export interface LongListProps<T> {
  items: readonly T[]
  rowKey: (item: T, index: number) => Key
  renderRow: (item: T, index: number) => ReactNode
  label: string
}

/** What a screen shows when it has nothing yet: a short title and, optional, the action that fills it (a `Button`). */
export interface EmptyProps {
  title: ReactNode
  action?: ReactNode
}
