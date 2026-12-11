import { chartLoaders, reportLoaders, type ModuleLoader } from './sources'
import type { ChartDeclaration } from './types'

// Pure, without React: which chart type each file is and which columns a declaration asks for. Kept out of the components
// so those files only export components (so the dev server hot-swaps them).

/** The type from the path of its `Chart.tsx`: `bar` if it is from the base (`./charts/bar/`), `app.<type>` if it is from the app. */
export function chartTypeOfPath(path: string): string | null {
  const match = /(?:^|\/)charts\/([a-z][a-z0-9_]*)\/Chart\.tsx$/.exec(path.replace(/\\/g, '/'))
  if (!match) return null
  return path.startsWith('./charts/') ? match[1]! : `app.${match[1]}`
}

/** The naming rule for a chart type's folder: lowercase at the start, then lowercase letters, digits or `_`. */
export const CHART_NAME_RULE = /^[a-z][a-z0-9_]*$/

/** The `charts/<name>/Chart.tsx` folders whose name breaks the rule: they are not a type, and it says why. */
export function rejectedChartFolders(loaders: Record<string, ModuleLoader> = chartLoaders): string[] {
  const out: string[] = []
  for (const path of Object.keys(loaders)) {
    const match = /(?:^|\/)charts\/([^/]+)\/Chart\.tsx$/.exec(path.replace(/\\/g, '/'))
    if (match && !CHART_NAME_RULE.test(match[1]!)) out.push(match[1]!)
  }
  return out.sort()
}

export function chartIndex(loaders: Record<string, ModuleLoader> = chartLoaders): Map<string, ModuleLoader> {
  const out = new Map<string, ModuleLoader>()
  for (const [path, loader] of Object.entries(loaders)) {
    const type = chartTypeOfPath(path)
    if (type) out.set(type, loader)
  }
  return out
}

/** The chart types that have code: those of the base and your own (`app.<type>`). */
export function registeredChartTypes(loaders: Record<string, ModuleLoader> = chartLoaders): string[] {
  return [...chartIndex(loaders).keys()].sort()
}

/** The `report.ts` of a screen, if it has one. */
export function reportPathOf(screenName: string, loaders: Record<string, ModuleLoader> = reportLoaders): string | null {
  return Object.keys(loaders).find((p) => p.replace(/\\/g, '/').endsWith(`/screens/${screenName}/report.ts`)) ?? null
}

const COLUMN_KEYS = ['x', 'y', 'y2', 'from', 'to', 'lane', 'category', 'source', 'target'] as const

/** The query columns that a chart names (by its known options), to report any that are missing. */
export function columnsOfChart(chart: ChartDeclaration): string[] {
  const c = chart as Record<string, unknown>
  const out: string[] = []
  for (const key of COLUMN_KEYS) if (typeof c[key] === 'string') out.push(c[key] as string)
  if (Array.isArray(c.series)) for (const s of c.series as Array<{ y?: unknown }>) if (typeof s?.y === 'string') out.push(s.y)
  if (Array.isArray(c.levels)) for (const l of c.levels) if (typeof l === 'string') out.push(l)
  const goal = c.goal as { column?: unknown } | undefined
  if (goal && typeof goal.column === 'string') out.push(goal.column)
  return [...new Set(out)]
}
