import { useState } from 'react'
import { useT } from '../../../i18n/I18n'
import { keyOf } from '../../data'
import { Notes, shapeOrProblem, ShapeProblem } from '../../kit'
import { squarify } from '../../layout'
import { treemap, type TreeNode } from '../../shapes'
import { Canvas, H, PALETTE, selectable, short, W } from '../../svg'
import type { ChartProps, TreemapChart } from '../../types'

/** Treemap: the area of each branch of `x` and its levels; a click goes down a level, the path above goes back up, and on the last level it opens its rows. */
export default function TreemapChartView({ chart, rows, format, onSelect }: ChartProps<TreemapChart>) {
  const t = useT()
  const [path, setPath] = useState<Array<string | null>>([])
  const s = chart.series[0]
  const shaped = shapeOrProblem(() => treemap(chart, rows, format))
  if ('problem' in shaped) return <ShapeProblem problem={shaped.problem} />
  const data = shaped.data
  const columns = [chart.x, ...chart.levels]
  let node: TreeNode = data.root
  for (const part of path) node = node.children.find((c) => c.path.at(-1) === part) ?? node
  const rects = squarify(node.children.map((c) => c.value), { x: 0, y: 0, w: W, h: H })
  const top = (c: TreeNode) => data.root.children.findIndex((r) => r.path[0] === c.path[0])
  const matchPath = (p: Array<string | null>) => (r: Record<string, unknown>) => p.every((part, d) => keyOf(r[columns[d]!]) === part)
  return (
    <>
      {path.length ? (
        <nav className="chart-crumbs" aria-label={t('report.treemap.path')}>
          <button type="button" onClick={() => setPath([])}>{t('report.treemap.all')}</button>
          {path.map((p, i) => (
            <button key={i} type="button" onClick={() => setPath(path.slice(0, i + 1))}>{format.key(p, undefined, columns[i])}</button>
          ))}
        </nav>
      ) : null}
      <Canvas label={format.text(chart.title)}>
        {node.children.map((c, i) => {
          const r = rects[i]!
          if (r.w <= 0 || r.h <= 0) return null
          const label = format.key(c.path.at(-1) ?? null, undefined, columns[c.path.length - 1])
          const leaf = c.children.length === 0
          const choose = leaf ? (onSelect ? () => onSelect({ label, match: matchPath(c.path) }) : undefined) : () => setPath(c.path)
          return (
            <g key={i}>
              <rect x={r.x} y={r.y} width={Math.max(r.w - 1, 0.5)} height={Math.max(r.h - 1, 0.5)} fill={PALETTE[Math.max(top(c), 0) % PALETTE.length]} {...selectable(choose)}>
                <title>{`${c.path.map((p, d) => format.key(p, undefined, columns[d])).join(' › ')}: ${format.number(c.value, s.format)}`}</title>
              </rect>
              {r.w > 50 && r.h > 18 ? <text className="treemap-label" x={r.x + 5} y={r.y + 15}>{short(label, Math.floor(r.w / 8))}</text> : null}
            </g>
          )
        })}
      </Canvas>
      <Notes items={[data.truncated && t('report.note.truncated', { n: chart.limit ?? 1000 }), data.withoutArea > 0 && t('report.note.without_area', { n: data.withoutArea })]} />
    </>
  )
}
