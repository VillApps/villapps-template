import { createContext, useContext } from 'react'

/** The custom-view screen being painted (set by `ViewHost`): the export permission belongs to it. */
export const ScreenContext = createContext<string | null>(null)

export const useScreenId = (): string | null => useContext(ScreenContext)
