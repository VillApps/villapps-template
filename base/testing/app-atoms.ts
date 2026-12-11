// Loads the app under test (`@villapps-app`: `app/`, or the example of the base in a bare template) into the fake
// engine, generically: its screens, menus and queries, with no per-app code. The sweep uses it.
import { FakeEngine } from './fake-engine'
import { atomEntry } from './fixtures'

type Json = Record<string, unknown>

const screens = import.meta.glob<Json>('@villapps-app/screens/*/screen.json', { eager: true, import: 'default' })
const menus = import.meta.glob<Json>('@villapps-app/menus/*.json', { eager: true, import: 'default' })
const queries = import.meta.glob<Json>('@villapps-app/queries/*.json', { eager: true, import: 'default' })
const views = import.meta.glob('@villapps-app/screens/*/View.tsx')

const dirOf = (path: string) => /screens\/([^/]+)\//.exec(path)?.[1] ?? path

/** A screen of the app that draws its own view (`view: custom` and a `View.tsx` next to its `screen.json`). */
export interface CustomView {
  /** The folder of the screen: how the sweep names it. */
  dir: string
  /** The id of the screen atom. */
  id: string
}

/** The custom views of the app under test. */
export function customViews(): CustomView[] {
  const withView = new Set(Object.keys(views).map(dirOf))
  return Object.entries(screens)
    .filter(([path, def]) => def.view === 'custom' && withView.has(dirOf(path)))
    .map(([path, def]) => ({ dir: dirOf(path), id: String(def.id) }))
}

/** Loads every view module. Views are lazy: this runs before the fake clock, so the shell's own import finds them cached. */
export async function preloadViews(): Promise<void> {
  await Promise.all(Object.values(views).map((load) => load()))
}

/** A fake engine holding the app's real atoms, with `home` as the first screen. Queries answer no rows (the fake cannot run SQL). */
export function engineForApp(home: string): FakeEngine {
  const fake = new FakeEngine()
  const app = fake.atoms.find((a) => a.kind === 'app')
  if (!app) throw new Error('The fake engine has no app atom.')
  ;(app.definition as unknown as Json).home = home
  fake.atoms = [
    app,
    ...Object.values(menus).map((m) => atomEntry({ kind: 'menu', id: String(m.id), ref: `menu:${m.id}` as never, definition: m as never })),
    ...Object.entries(screens).map(([path, s]) =>
      atomEntry({ kind: 'screen', id: String(s.id), ref: `screen:${s.id}` as never, file: `app/screens/${dirOf(path)}/screen.json`, definition: s as never }),
    ),
  ]
  for (const q of Object.values(queries)) {
    fake.defineQuery({ id: String(q.id), tablesRead: [], columns: [], ...(q.params ? { params: q.params as never } : {}), run: () => [] })
  }
  return fake
}
