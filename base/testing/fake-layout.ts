import type { AtomEntry, Brand, Layout, LayoutBlock, LayoutPart, LayoutParts, MenuDefinition, PlacedBlock, ScreenDefinition } from '../sdk'

// The layout, the cover and the brand (contract v1, `app-state.yaml`) of the fake engine: pure computations with the
// contract rules that the page can see.

/** What the owner arranged of a screen. */
export type OwnerLayout = Partial<Record<LayoutPart, { blocks: PlacedBlock[]; changed_at: string }>>
export type LayoutProblem = { field: string; rule: string; message: string }

const MIN_HEIGHT: Record<string, number> = { file: 4, photo: 5, video: 5, audio: 5, location: 4 }
const MAX_Y: Record<LayoutPart, number> = { form: 399, list: 199 }
const NO_DEFAULT = ['relation', 'multi_relation', 'file', 'photo', 'video', 'audio', 'scan']

/** The blocks of each part: the fields in their order and then the details; the table and the panel, if there is one. */
export function blocksOf(screen: ScreenDefinition, part: LayoutPart): LayoutBlock[] {
  if (part === 'list') {
    return screen.panel
      ? [
          { block: 'table', min_height: 4, can_hide: false },
          { block: 'panel', min_height: 2, can_hide: true },
        ]
      : []
  }
  const details = [...new Set((screen.details ?? []).map((d) => d.screen))]
  return [
    ...(screen.fields ?? []).map((f) => ({
      block: f.name,
      min_height: MIN_HEIGHT[f.type] ?? 2,
      can_hide: !f.required || (f.default !== undefined && !NO_DEFAULT.includes(f.type)),
    })),
    ...details.map((id) => ({ block: `detail.${id}`, min_height: 6, can_hide: true })),
  ]
}

/** The rules with which the engine rejects an owner's layout. */
export function layoutProblems(screen: ScreenDefinition, parts: LayoutParts): LayoutProblem[] {
  const out: LayoutProblem[] = []
  for (const part of ['form', 'list'] as const) {
    const sent = parts[part]
    if (!sent) continue
    const known = new Map(blocksOf(screen, part).map((b) => [b.block, b]))
    if (part === 'list' && known.size === 0) {
      out.push({ field: '/list', rule: 'layout_list_needs_panel', message: 'The screen has no panel.' })
      continue
    }
    const seen = new Set<string>()
    sent.forEach((b, i) => {
      const bad = (rule: string, message: string) => out.push({ field: `/${part}/${i}`, rule, message })
      const block = known.get(b.block)
      if (!block) return bad('layout_unknown_block', `${b.block} is not a block of the ${part}.`)
      if (seen.has(b.block)) bad('layout_repeated_block', `${b.block} is named twice.`)
      seen.add(b.block)
      if (b.x + b.width > 12) bad('layout_out_of_grid', `${b.block} goes past column 12.`)
      if (b.height < block.min_height) bad('layout_block_too_small', `${b.block} needs a height of ${block.min_height}.`)
      if (b.hidden && !block.can_hide) bad(b.block === 'table' ? 'layout_table_hidden' : 'layout_required_hidden', `${b.block} cannot be hidden.`)
    })
    if (part === 'form' && [...known.keys()].every((name) => sent.some((b) => b.block === name && b.hidden))) {
      out.push({ field: '/form', rule: 'layout_nothing_visible', message: 'Every block of the form is hidden.' })
    }
  }
  return out
}

/** A list of blocks resolved as the contract says: no foreign or repeated ones, inside the grid, with new ones in place and nothing overlapping. */
export function resolveBlocks(screen: ScreenDefinition, part: LayoutPart, raw: PlacedBlock[]): PlacedBlock[] {
  const known = new Map(blocksOf(screen, part).map((b) => [b.block, b]))
  const out: PlacedBlock[] = []
  for (const b of raw) {
    const block = known.get(b.block)
    if (!block || out.some((o) => o.block === b.block)) continue
    const x = Math.min(b.x, 11)
    out.push({ block: b.block, x, y: b.y, width: Math.min(b.width, 12 - x), height: Math.max(b.height, block.min_height), hidden: b.hidden === true && block.can_hide })
  }
  const isDetail = (name: string) => name.startsWith('detail.')
  const missing = [...known.values()].filter((k) => !out.some((o) => o.block === k.block))
  const bottom = (blocks: PlacedBlock[]) => blocks.reduce((m, b) => Math.max(m, b.y + b.height), 0)
  const add = (blocks: LayoutBlock[], at: number) => {
    for (const b of blocks) {
      out.push({ block: b.block, x: 0, y: at, width: 12, height: b.min_height, hidden: false })
      at += b.min_height
    }
  }
  if (part === 'form') {
    const fresh = missing.filter((b) => !isDetail(b.block))
    const floor = bottom(out.filter((b) => !isDetail(b.block)))
    const grown = fresh.reduce((sum, b) => sum + b.min_height, 0)
    for (const b of out) if (b.y >= floor) b.y += grown
    add(fresh, floor)
  }
  add(missing.filter((b) => part === 'list' || isDetail(b.block)), bottom(out))
  const placed: PlacedBlock[] = []
  for (const b of [...out].sort((a, c) => a.y - c.y || a.x - c.x)) {
    for (;;) {
      const hit = placed.find((o) => o.x < b.x + b.width && b.x < o.x + o.width && o.y < b.y + b.height && b.y < o.y + o.height)
      if (!hit) break
      b.y = hit.y + hit.height
    }
    b.y = Math.min(b.y, MAX_Y[part])
    placed.push(b)
  }
  return out
}

/** The layout in force for the caller: the owner's wins, then the file's, and with neither, `null`. */
export function layoutOf(screen: ScreenDefinition, owner: OwnerLayout | undefined, canArrange: boolean, hidden: ReadonlySet<string>): Layout {
  const shown = <T extends { block: string }>(blocks: T[]) => blocks.filter((b) => !hidden.has(b.block))
  const part = (name: LayoutPart) => {
    const mine = owner?.[name]
    const raw = mine?.blocks ?? screen.layout?.[name]
    if (!raw || blocksOf(screen, name).length === 0) return null
    return { origin: mine ? 'owner' : 'app', changed_at: mine?.changed_at ?? null, blocks: shown(resolveBlocks(screen, name, raw)) }
  }
  return {
    screen: screen.id,
    form: part('form'),
    list: part('list'),
    form_blocks: shown(blocksOf(screen, 'form')),
    list_blocks: shown(blocksOf(screen, 'list')),
    can_arrange: canArrange,
  } as Layout
}

/** The entries that the app's menu declares and that the caller can open. */
export function accessesOf(atoms: AtomEntry[]): { declared: boolean; accesses: Array<{ screen: string; label: string; icon: string | null }> } {
  const menu = atoms.find((a) => a.kind === 'menu' && a.id === 'app.main')?.definition as unknown as MenuDefinition | undefined
  const localText = (value: unknown, fallback: string) => (typeof value === 'string' ? value : ((value as Record<string, string> | undefined)?.en ?? fallback))
  const accesses = (menu?.home?.accesses ?? []).flatMap((access) => {
    const entry = atoms.find((a) => a.kind === 'screen' && a.id === access.screen)
    if (!entry?.granted) return []
    const title = (entry.definition as { title?: unknown } | null)?.title
    return [{ screen: access.screen, label: localText(access.label ?? title, access.screen), icon: access.icon ?? null }]
  })
  return { declared: menu?.home !== undefined, accesses }
}

export const NO_BRAND: Brand = { origin: 'none', company: null, color: null, second_color: null, logo: null, changed_at: null }
