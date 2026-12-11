import { viewLoaders } from './sources'
import { reportPathOf } from '../reports/registry'

// Outside `ViewHost.tsx` so that file only exports components: this way, when a new view appears, the development
// server swaps it hot (Fast Refresh) without rebuilding the page.

export const nameOf = (screenId: string) => screenId.slice(screenId.indexOf('.') + 1)

/** Views and reports with code belong to the `app.*` screens: an `own.*` (own layer) is always drawn with the base capture, even if its name matches that of a system one. */
export const isAppScreen = (screenId: string) => screenId.startsWith('app.')

export const pathOf = (screenId: string) => !isAppScreen(screenId) ? null : Object.keys(viewLoaders).find((p) => p.endsWith(`/screens/${nameOf(screenId)}/View.tsx`)) ?? null

/** Does this screen carry its own `View.tsx` (or its `report.ts`) next to its `screen.json`? Then that draws it and not the generic capture. */
export function hasView(screenId: string): boolean {
  return pathOf(screenId) !== null || (isAppScreen(screenId) && reportPathOf(nameOf(screenId)) !== null)
}
