// The core of the screen sweep: mounts one tree, lets it settle, then advances a fake clock with no data changes and
// counts the elements React re-rendered per idle second and the primary buttons in view. Only the fake clock's own
// timers are seen: a timer longer than the idle window (5 s) never fires, so the sweep cannot see what it would redraw.
//
// React reports its commits to a DevTools hook only if the hook exists when `react-dom` loads, and the test setup has
// already loaded it. So the live fiber tree is read after every small step of the clock instead, and a component counts
// as re-rendered when its fiber changed since the last read (see `RenderCounter`).
import type { ReactElement } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { vi } from 'vitest'

type Fiber = {
  tag: number
  flags: number
  child: Fiber | null
  sibling: Fiber | null
  alternate: Fiber | null
  memoizedProps: unknown
  memoizedState: unknown
  stateNode: unknown
}

// Host (DOM element) fibers: the elements a component's own JSX output draws.
const HOST_ELEMENT_TAG = 5

/**
 * Elements re-rendered per idle second that a screen may cost. Measured with the synthetic views of the core test:
 * a clock on its own leaf (1 span) costs 2 per second; a whole-screen clock costs 13 with 4 rows and 44 with 40 rows.
 * 8 leaves room for a leaf clock with an icon and a label, and stays under the smallest whole-screen clock.
 */
export const IDLE_RENDER_BUDGET = 8

// Fiber tags of what the author writes as a component: function, class, forwardRef, memo and simple memo.
const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15])
const PERFORMED_WORK = 1

interface Seen {
  current: Fiber
  props: unknown
  state: unknown
}

/** Host element fibers under `fiber` down to the next component boundary: what the component itself draws. */
function ownElements(fiber: Fiber | null): number {
  let n = 0
  for (let f = fiber; f; f = f.sibling) {
    if (COMPONENT_TAGS.has(f.tag)) continue
    if (f.tag === HOST_ELEMENT_TAG) n++
    n += ownElements(f.child)
  }
  return n
}

/**
 * Weighs what rendered between two reads of the fiber tree: each component that rendered counts one, plus the
 * host elements it draws itself (down to the next component); a child component that bailed out counts nothing, nor
 * what is under it. A component rendered if it was mounted since
 * the last read, or if its fiber was swapped for its alternate by a commit that performed work on it (what React
 * DevTools checks), or if its props or its hook state are no longer the same objects (a second render in the same step
 * brings the fiber back to where it was, but not its props or state).
 */
export class RenderCounter {
  private seen = new WeakMap<Fiber, Seen>()

  /** Reads the tree under `root` (the live root fiber) and returns how many elements rendered since the last read. */
  read(root: Fiber): number {
    let count = 0
    const visit = (fiber: Fiber | null) => {
      for (let f = fiber; f; f = f.sibling) {
        if (COMPONENT_TAGS.has(f.tag)) {
          const before = this.seen.get(f) ?? (f.alternate ? this.seen.get(f.alternate) : undefined)
          const swapped = before !== undefined && before.current !== f && (f.flags & PERFORMED_WORK) === PERFORMED_WORK
          if (!before || swapped || before.props !== f.memoizedProps || before.state !== f.memoizedState) count += 1 + ownElements(f.child)
          const now: Seen = { current: f, props: f.memoizedProps, state: f.memoizedState }
          this.seen.set(f, now)
          if (f.alternate) this.seen.set(f.alternate, now)
        }
        visit(f.child)
      }
    }
    visit(root.child)
    return count
  }
}

/** The live root fiber of a container mounted with `createRoot`, or null. */
export function rootFiberOf(container: Element): Fiber | null {
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'))
  if (!key) return null
  const host = (container as unknown as Record<string, Fiber>)[key]
  return (host?.stateNode as { current: Fiber } | null | undefined)?.current ?? null
}

export interface SweepResult {
  /** Elements re-rendered (components plus the elements they draw) in each second of idle time. */
  idlePerSecond: number[]
  /** Why the view did not mount (the base's "piece failed" notice, or its own root never rendered); null if it did. */
  notMounted: string | null
  /** The visible `button.primary` elements, by their text. */
  primaries: string[]
}

export interface SweepOptions {
  /** Fake time to let loading, queries and lazy views finish before counting (default 3000 ms). */
  settleMs?: number
  /** Seconds of idle time to count (default 5). */
  idleSeconds?: number
}

/** Visible: not inside `[hidden]`, `[aria-hidden=true]`, `[inert]` and not `display: none` itself or in an ancestor. */
export function isVisible(el: Element): boolean {
  if (el.closest('[hidden],[aria-hidden="true"],[inert]')) return false
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e as HTMLElement).style?.display === 'none') return false
  }
  return true
}

// The clock fakes timers, animation frames and `performance.now`, so a requestAnimationFrame loop is seen too.
type FakeMethod = NonNullable<NonNullable<Parameters<typeof vi.useFakeTimers>[0]>['toFake']>[number]
const FAKED: FakeMethod[] = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance']

/** Why the view under `container` is not showing, or null: the base's failure notice, or no root of the view's own. */
export function notMountedReason(container: Element): string | null {
  const failed = container.querySelector('.piece-failed')
  if (failed) return `the view threw and the base showed its failure notice: ${failed.querySelector('pre')?.textContent ?? 'unknown error'}`
  const own = container.querySelector('[data-own-view]')
  if (!own) return 'the view never rendered: the screen is not drawn by its own View.tsx'
  const children = [...own.children]
  if (children.length === 0 || (children.length === 1 && children[0]?.matches('p.muted'))) return 'the view never rendered its own root (nothing but the loading notice)'
  return null
}

/** The failures of one screen, each naming it (`dir`); empty when the screen passes. */
export function sweepFailures(dir: string, result: SweepResult, budget: number = IDLE_RENDER_BUDGET): string[] {
  const failures: string[] = []
  if (result.notMounted) failures.push(`Screen "${dir}" did not mount: ${result.notMounted}.`)
  if (result.primaries.length > 1) failures.push(`Screen "${dir}" shows ${result.primaries.length} primary buttons at once (${result.primaries.join(' | ')}): keep one.`)
  const worst = Math.max(0, ...result.idlePerSecond)
  if (worst > budget) failures.push(`Screen "${dir}" re-renders ${worst} elements per idle second (budget ${budget}): a clock or timer is re-rendering the whole screen; keep its state in a small child component.`)
  return failures
}

/**
 * Mounts `element`, settles it, advances the fake clock with no data changes and measures. Cleans up its tree.
 * Lazy views must already be loaded (`preloadViews`) so the fake clock does not wait on real imports.
 */
export async function measureIdle(element: ReactElement, options: SweepOptions = {}): Promise<SweepResult> {
  const settleMs = options.settleMs ?? 3000
  const seconds = options.idleSeconds ?? 5
  vi.useFakeTimers({ shouldAdvanceTime: false, toFake: FAKED })
  try {
    window.location.hash = ''
    const { container } = render(element)
    // Small steps so promises and timers interleave as in the window.
    for (let t = 0; t < settleMs; t += 50) await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    const notMounted = notMountedReason(container)
    const counter = new RenderCounter()
    const rootOf = () => rootFiberOf(container)
    const baseline = rootOf()
    if (baseline) counter.read(baseline)
    const idlePerSecond: number[] = []
    for (let s = 0; s < seconds; s++) {
      let rendered = 0
      for (let i = 0; i < 10; i++) {
        await act(async () => { await vi.advanceTimersByTimeAsync(100) })
        const root = rootOf()
        if (root) rendered += counter.read(root)
      }
      idlePerSecond.push(rendered)
    }
    const primaries = [...document.querySelectorAll('button.primary')].filter(isVisible).map((b) => b.textContent?.trim() ?? '')
    return { idlePerSecond, notMounted, primaries }
  } finally {
    cleanup()
    vi.useRealTimers()
  }
}
