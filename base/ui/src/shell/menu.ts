import type { AtomEntry, LocalizedText, MenuDefinition } from '../../../sdk'

export interface VisibleLeaf {
  label: LocalizedText
  icon?: string
  screen: string
}

export interface VisibleEntry {
  label: LocalizedText
  icon?: string
  screen?: string
  items?: VisibleLeaf[]
}

/** An entry is seen if its screen exists and the person (the AI, for the page) can see it. Menus are not granted. */
export function usable(entry: AtomEntry | undefined): boolean {
  return !!entry && entry.granted && entry.state !== 'unavailable'
}

/**
 * The menu derived from what was granted: each entry of `menus/main.json` stays if its screen can be seen and a group
 * stays if any of it remains. With no declared menu, all the visible screens that are not hidden.
 */
export function visibleMenu(menu: MenuDefinition | null, screens: Map<string, AtomEntry>): VisibleEntry[] {
  if (!menu) {
    const seen = new Set<AtomEntry>()
    const out: VisibleEntry[] = []
    for (const entry of screens.values()) {
      if (seen.has(entry)) continue
      seen.add(entry)
      const def = entry.definition as { hidden?: boolean; title?: LocalizedText } | null
      if (!usable(entry) || def?.hidden) continue
      out.push({ label: def?.title ?? entry.id, screen: entry.id })
    }
    return out
  }
  const out: VisibleEntry[] = []
  for (const entry of menu.entries) {
    if (entry.items) {
      const items = entry.items.filter((leaf) => usable(screens.get(leaf.screen))).map((leaf) => ({ ...leaf, screen: screens.get(leaf.screen)!.id }))
      if (items.length > 0) out.push({ label: entry.label, icon: entry.icon, items })
    } else if (entry.screen && usable(screens.get(entry.screen))) {
      out.push({ label: entry.label, icon: entry.icon, screen: screens.get(entry.screen)!.id })
    }
  }
  return out
}

/** Is it an atom of the own layer (what the client added on top of a system)? */
const isOwn = (id: string) => id.startsWith('own.')

const definitionOf = (entry: AtomEntry | undefined) => (entry?.definition ?? null) as unknown as MenuDefinition | null

/** The app's menu: the one named `app.main` or the first that is not from the own layer. */
export function mainMenu(menus: Map<string, AtomEntry>): MenuDefinition | null {
  return definitionOf(menus.get('app.main') ?? [...menus.values()].find((m) => !isOwn(m.id)))
}

/**
 * The app's menu and, at the end, what is own: the entries of the own layer's menus and each visible own screen that
 * none names, so that what the client added to a system can be opened without touching the system's menu.
 */
export function appMenu(menus: Map<string, AtomEntry>, screens: Map<string, AtomEntry>): VisibleEntry[] {
  const own = [...menus.values()].filter((m) => isOwn(m.id))
  const ownScreens = new Map([...screens].filter(([, entry]) => isOwn(entry.id)))
  const main = mainMenu(menus)
  const out = visibleMenu(main, main ? screens : new Map([...screens].filter(([, entry]) => !isOwn(entry.id))))
  for (const menu of own) if (menu.definition) out.push(...visibleMenu(definitionOf(menu), screens))
  const listed = new Set(out.flatMap((e) => [e.screen, ...(e.items ?? []).map((i) => i.screen)]))
  return [...out, ...visibleMenu(null, ownScreens).filter((e) => !listed.has(e.screen))]
}

/** The first screen the menu opens. */
export function firstScreen(entries: VisibleEntry[]): string | null {
  for (const entry of entries) {
    if (entry.screen) return entry.screen
    if (entry.items?.[0]) return entry.items[0].screen
  }
  return null
}
