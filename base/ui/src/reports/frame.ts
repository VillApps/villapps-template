import { createContext, useContext, useEffect } from 'react'

/** What the canvas of a base chart owes its card: whether its marks open something and where to leave its drawing. */
export interface ChartFrame {
  interactive: boolean
  setSvg: (svg: SVGSVGElement | null) => void
  /** The chart could not be drawn (badly declared, missing its type, or its code failed). */
  setUndrawn?: (undrawn: boolean) => void
}

export const ChartFrameContext = createContext<ChartFrame>({ interactive: false, setSvg: () => undefined })

/** While in view, the chart of this card could not be drawn. */
export function Undrawn() {
  const { setUndrawn } = useContext(ChartFrameContext)
  useEffect(() => {
    setUndrawn?.(true)
    return () => setUndrawn?.(false)
  }, [setUndrawn])
  return null
}
