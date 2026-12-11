import type { ComponentType } from 'react'
import type { PanelProps } from './PanelHost'

export type PanelLoader = () => Promise<{ default: ComponentType<PanelProps> }>

// A screen's own panel is `screens/<name>/Panel.tsx` next to its `screen.json`: it is found by being there.
export const panelLoaders = import.meta.glob('@villapps-app/screens/*/Panel.tsx') as Record<string, PanelLoader>
