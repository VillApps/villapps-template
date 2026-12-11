import type { CSSProperties, ReactElement, ReactNode } from 'react'
import type { LayoutPart, PlacedBlock } from '../../../sdk'
import { heightInPx, isFixedHeight, stackOrder, withVisible } from './layout'
import { useLayout } from './layouts'

export interface BlockContent {
  block: string
  node: ReactNode
}

/**
 * The blocks of a part in their place on the grid, or one after another if there is no layout; in a narrow space they
 * stack. What has no place (a reserved field, a newly added one) goes at the end at full width: it is never lost.
 * The tree is the same with and without a layout, so that what was typed stays there if it changes.
 */
export function LayoutGrid({ part, blocks, contents }: { part: LayoutPart; blocks: readonly PlacedBlock[] | null; contents: BlockContent[] }) {
  const byName = new Map(contents.map((c) => [c.block, c.node]))
  const known = new Set((blocks ?? []).map((b) => b.block))
  const bottom = (blocks ?? []).reduce((m, b) => Math.max(m, b.y + b.height), 0)
  const boxes: Array<PlacedBlock | { block: string }> = [
    ...(blocks ? stackOrder(blocks).filter((b) => byName.has(b.block)) : []),
    ...contents.filter((c) => !known.has(c.block)).map((c, i) => (blocks ? { block: c.block, x: 0, y: bottom + i, width: 12, height: 1 } : { block: c.block })),
  ]
  const style = (b: PlacedBlock) =>
    ({
      '--col': b.x + 1,
      '--row': b.y + 1,
      '--columns': b.width,
      '--rows': b.height,
      '--height': `${heightInPx(part, b.height)}px`,
    }) as CSSProperties
  return (
    <div className={`layout layout-${part} ${blocks ? 'arranged' : 'plain'}`}>
      <div className="layout-grid">
        {boxes.map((b) => (
          <div
            key={b.block}
            className={known.has(b.block) && isFixedHeight(part, b.block) ? 'layout-cell fixed-height' : 'layout-cell'}
            data-block={b.block}
            style={'width' in b ? style(b) : undefined}
          >
            {byName.get(b.block)}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The fields of a record sheet according to its layout. `shown` are those that cannot be hidden now (they carry an error or a
 * proposed value); `details`, the detail panels, if the layout also arranges them.
 */
export function FormLayout({ screenId, children, shown, details = [] }: { screenId: string; children: ReactElement[]; shown: ReadonlySet<string>; details?: BlockContent[] }) {
  const { layout } = useLayout(screenId)
  const blocks = layout?.form ? withVisible(layout.form.blocks, shown) : null
  return <LayoutGrid part="form" blocks={blocks} contents={[...children.map((node) => ({ block: String(node.key), node })), ...details]} />
}
