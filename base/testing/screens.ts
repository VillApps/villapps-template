import type { FieldRule } from '../sdk'
import { FakeEngine } from './fake-engine'
import { atomEntry } from './fixtures'

export interface TestScreen {
  name: string
  title?: string
  fields: Array<Record<string, unknown>>
  columns: string[]
  list?: Record<string, unknown>
  extra?: Record<string, unknown>
}

/** An engine with only these screens; the first one is the one that opens. */
export function engineWith(...screens: TestScreen[]): FakeEngine {
  const fake = new FakeEngine()
  const app = fake.atoms.find((a) => a.kind === 'app')!
  ;(app.definition as unknown as { home: string }).home = `app.${screens[0]!.name}`
  fake.atoms = [
    app,
    atomEntry({
      kind: 'menu',
      id: 'app.main',
      ref: 'menu:app.main',
      definition: { kind: 'menu', id: 'app.main', entries: screens.map((s) => ({ label: s.title ?? s.name, screen: `app.${s.name}` })) } as never,
    }),
    ...screens.map((s) =>
      atomEntry({
        kind: 'screen',
        id: `app.${s.name}`,
        ref: `screen:app.${s.name}` as never,
        definition: {
          kind: 'screen',
          id: `app.${s.name}`,
          title: s.title ?? s.name,
          table: s.name,
          fields: s.fields.map((f) => ({ label: f.name, ...f })) as unknown as FieldRule[],
          list: { columns: s.columns, ...s.list },
          ...s.extra,
        } as never,
      }),
    ),
  ]
  return fake
}
