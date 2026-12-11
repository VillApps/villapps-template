import type { ComponentType } from 'react'
import type { ViewProps } from './ViewHost'

export type ViewLoader = () => Promise<{ default: ComponentType<ViewProps> }>

// An own screen is `screens/<name>/View.tsx` next to its `screen.json`: it is found by being there.
// `@villapps-app` is the folder of the app that runs (`app/`, or the base's example if that is what was started);
// each view is loaded separately, only when its screen is opened.
export const viewLoaders = import.meta.glob('@villapps-app/screens/*/View.tsx') as Record<string, ViewLoader>
