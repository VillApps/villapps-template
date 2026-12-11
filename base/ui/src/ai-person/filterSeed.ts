import type { BaseFieldType } from '../../../sdk'
import type { Translate } from '../i18n/I18n'
import { toFilter, type FilterDraft } from '../capture/filters'

/** What an AI command sows into the list, as if the person had typed it. `key` changes with each command. */
export interface ListSeed {
  key: number
  search?: string
  filter?: unknown[]
  order?: string
}

type Item = { field?: string; op?: string; value?: unknown; value2?: unknown; all?: Item[]; any?: Item[] }

const same = (a: Item, b: Item): boolean => a.field === b.field && a.op === b.op && a.value === b.value && a.value2 === b.value2

/**
 * Splits a contract filter: what the filter bar would write the same way goes to the bar; the rest (groups, engine
 * columns, values the bar would send in another form) stays as is, to be sent unchanged.
 */
export function splitFilter(filter: unknown[], baseOfField: (name: string) => BaseFieldType | undefined): { drafts: FilterDraft[]; rest: unknown[] } {
  const drafts: FilterDraft[] = []
  const rest: unknown[] = []
  for (const raw of filter) {
    const item = raw as Item
    if (item.field && item.op && baseOfField(item.field)) {
      const draft: FilterDraft = { field: item.field, op: item.op, value: item.value === undefined ? '' : String(item.value), value2: item.value2 === undefined ? '' : String(item.value2) }
      const back = toFilter([draft], baseOfField)[0] as Item | undefined
      if (back && same(back, item)) {
        drafts.push(draft)
        continue
      }
    }
    rest.push(raw)
  }
  return { drafts, rest }
}

/** A condition or a group, in words. */
export function describeFilter(raw: unknown, labelOf: (field: string) => string, t: Translate): string {
  const item = raw as Item
  const group = item.all ?? item.any
  if (group) return `(${group.map((inner) => describeFilter(inner, labelOf, t)).join(` ${t(item.all ? 'filter.and' : 'filter.or')} `)})`
  const value = item.value === undefined ? '' : ` ${String(item.value)}${item.value2 === undefined ? '' : ` – ${String(item.value2)}`}`
  return `${labelOf(item.field ?? '')} ${t(`op.${item.op}`)}${value}`
}
