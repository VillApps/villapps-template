// Contract icons (`menu.schema.json`), drawn with simple 24x24 strokes.
const PATHS: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  report: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6',
  table: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-8',
  source: 'M12 3c4.5 0 8 1.3 8 3s-3.5 3-8 3-8-1.3-8-3 3.5-3 8-3zM4 6v12c0 1.7 3.5 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.5 3 8 3s8-1.3 8-3',
  document: 'M6 3h9l4 4v14H6zM14 3v5h5',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  money: 'M3 6h18v12H3zM12 9v6M9.5 10.5c0-1 1-1.5 2.5-1.5s2.500.8 2.500 1.700-1 1.300-2.500 1.300-2.500.5-2.500 1.500 1 1.500 2.500 1.500 2.500-.5 2.500-1.500',
  people: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M17 11a2.500 2.500 0 100-5M18 14c2 .5 3 2.500 3 5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  folder: 'M3 6h6l2 2h10v11H3z',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100',
  tag: 'M3 12V4h8l10 10-8 8zM7.500 7.500h.01',
  refresh: 'M20 11a8 8 0 10-2.300 5.700M20 4v7h-7',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  export: 'M12 3v12M8 7l4-4 4 4M5 14v7h14v-7',
  // The menu's access to the engine's Messages screen, with the same glyph the engine draws.
  chat: 'M4 5h16v11H10l-4 4v-4H4z',
  // The menu's fold button: the panel with its divider and a chevron toward the side it moves to.
  fold: 'M4 5h16v14H4zM9.500 5v14M16 9.500 13.500 12l2.500 2.500',
  unfold: 'M4 5h16v14H4zM9.500 5v14M13.500 9.500 16 12l-2.500 2.500',
}

/** Does the contract icon exist? The menu shows the initials of an entry whose icon is missing or unknown. */
export const hasIcon = (name?: string): boolean => !!name && name in PATHS

export function Icon({ name }: { name?: string }) {
  const path = name ? PATHS[name] : undefined
  if (!path) return <span className="icon icon-empty" aria-hidden="true" />
  return (
    <svg className="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}
