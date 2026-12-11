import { nameOf } from '../views/find'
import { panelLoaders } from './sources'

// Outside `PanelHost.tsx` so that file only exports components (so it is hot-swappable).

/** The `Panel.tsx` of a screen, if it has one. */
export const panelPathOf = (screenId: string): string | null =>
  Object.keys(panelLoaders).find((p) => p.replace(/\\/g, '/').endsWith(`/screens/${nameOf(screenId)}/Panel.tsx`)) ?? null
