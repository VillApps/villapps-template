import { lazy, Suspense, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { ErrorBoundary } from './ErrorBoundary'
import { fieldTypeOf, useAtomIndex } from './engine/EngineContext'
import type { FieldCellComponent, FieldCellProps, FieldEditorComponent, FieldEditorProps } from './field-types'
import { FIELD_TYPE_KEYS, isBaseFieldType, type FieldRule } from '../../sdk'
import { cellLoaders, editorLoaders } from './fieldTypeSources'

// Everything is registered by being in its folder: a field type is `field-types/<id>/` with its Editor.tsx and its
// Cell.tsx, in the base or in the app (see `fieldTypeSources.ts`). Each component runs inside its own error boundary.
//
// Each field type receives its own props; here they are only loaded and passed through as they are.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = ComponentType<any>
type Loader = () => Promise<unknown>
type Part = 'editor' | 'cell'

/** The key of a type by its path: `base.<id>` if it lives in `base/field-types/`, `app.<id>` if it lives in the app folder. */
export function typeKeyOfPath(path: string, part: string): string | null {
  const match = new RegExp(`field-types/([^/]+)/${part}\\.tsx$`).exec(path)
  if (!match) return null
  // Those of the base are globbed with a relative path (`../../field-types/…`) and live in `…/base/field-types/`;
  // everything else belongs to the app that runs (`app/`, or `base/example/app/`).
  const ofBase = /^(\.\.\/)+field-types\//.test(path) || /\/base\/field-types\//.test(path)
  return `${ofBase ? 'base' : 'app'}.${match[1]}`
}

const byKey: Record<Part, Map<string, Loader>> = { editor: new Map(), cell: new Map() }
for (const [path, loader] of Object.entries(editorLoaders)) {
  const key = typeKeyOfPath(path, 'Editor')
  if (key) byKey.editor.set(key, loader as Loader)
}
for (const [path, loader] of Object.entries(cellLoaders)) {
  const key = typeKeyOfPath(path, 'Cell')
  if (key) byKey.cell.set(key, loader as Loader)
}

const lazyCache = new Map<string, AnyComponent>()
function lazyComponent(part: Part, key: string): AnyComponent | null {
  const loader = byKey[part].get(key)
  if (!loader) return null
  const cacheKey = `${part}:${key}`
  let component = lazyCache.get(cacheKey)
  if (!component) {
    component = lazy(loader as () => Promise<{ default: AnyComponent }>)
    lazyCache.set(cacheKey, component)
  }
  return component
}

/** Releases a half-loaded component so that the next attempt imports it again. */
function forget(part: Part, key: string) {
  lazyCache.delete(`${part}:${key}`)
}

/** The field type ids with screen code (for the guide and the tests). */
export function registeredFieldTypes(): string[] {
  return [...new Set([...byKey.editor.keys(), ...byKey.cell.keys()])].sort()
}

/**
 * Which component draws a type: its own if it has code, otherwise that of its base type (an own type without an
 * `Editor.tsx` is edited like the type it is built on).
 */
export function resolveTypeKeys(type: string, baseOf: (id: string) => string | null): string[] {
  if (isBaseFieldType(type)) return [`base.${type}`]
  const base = baseOf(type)
  return base ? [type, `base.${base}`] : [type]
}

/**
 * A field whose type is a `field-type` atom takes its rules from that atom (options, maximums, decimals...): the
 * schema does not let them be repeated on the field. Its component, if it has no code of its own, is that of the base type.
 */
function useEffectiveField(field: FieldRule): FieldRule {
  const index = useAtomIndex()
  return useMemo(() => {
    if (isBaseFieldType(field.type)) return field
    const def = fieldTypeOf(index.fieldTypes.get(field.type))
    if (!def) return field
    const rules: Partial<FieldRule> = {}
    for (const key of ['pattern', 'min', 'max', 'options', 'decimals', ...FIELD_TYPE_KEYS] as const) if (def[key] !== undefined) Object.assign(rules, { [key]: def[key] })
    return { ...rules, ...field }
  }, [field, index])
}

function useTypeKeys(type: string): string[] {
  const index = useAtomIndex()
  return useMemo(
    () => resolveTypeKeys(type, (id) => fieldTypeOf(index.fieldTypes.get(id))?.base ?? null),
    [type, index],
  )
}

function pickComponent(part: Part, keys: string[]): { key: string; Component: AnyComponent } | null {
  for (const key of keys) {
    const Component = lazyComponent(part, key)
    if (Component) return { key, Component }
  }
  return null
}

/** The Editor or Cell of an own type (`app.<id>`) is app code: what it marks is not the base's, so it goes inside
 * `data-own-view`. Those of the base's own types are not wrapped. */
function OwnCode({ typeKey, children }: { typeKey: string; children: ReactNode }) {
  if (!typeKey.startsWith('app.')) return <>{children}</>
  return <span data-own-view style={{ display: 'contents' }}>{children}</span>
}

export function FieldEditor(props: FieldEditorProps) {
  const field = useEffectiveField(props.field)
  const keys = useTypeKeys(props.field.type)
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const picked = useMemo(() => pickComponent('editor', keys), [keys, attempt])
  if (!picked) return <span className="muted">{props.field.type}</span>
  const Component = picked.Component as unknown as FieldEditorComponent
  return (
    <ErrorBoundary name={`field type ${picked.key} (Editor)`} resetKey={picked.Component} onRetry={() => {
        forget('editor', picked.key)
        setAttempt((n) => n + 1)
      }}>
      <Suspense fallback={<span className="muted">…</span>}>
        <OwnCode typeKey={picked.key}>
          <Component {...props} field={field} />
        </OwnCode>
      </Suspense>
    </ErrorBoundary>
  )
}

export function FieldCell(props: FieldCellProps) {
  const field = useEffectiveField(props.field)
  const keys = useTypeKeys(props.field.type)
  const picked = useMemo(() => pickComponent('cell', keys), [keys])
  if (!picked) return <>{String(props.value ?? '')}</>
  const Component = picked.Component as unknown as FieldCellComponent
  return (
    <ErrorBoundary name={`field type ${picked.key} (Cell)`} resetKey={picked.Component} fallback={(error, name) => <span className="cell-failed" title={`${name}: ${error.message}`}>!</span>}>
      <Suspense fallback={<span className="muted" data-loading="cell">…</span>}>
        <OwnCode typeKey={picked.key}>
          <Component {...props} field={field} />
        </OwnCode>
      </Suspense>
    </ErrorBoundary>
  )
}
