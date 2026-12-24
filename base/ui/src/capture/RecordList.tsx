import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EngineError, SEE_LIMITS, distanceText, distanceUnit, isFileFieldType, pointOf, treeOf, type EngineRecord, type Near, type RecordPage, type ScreenDefinition } from '../../../sdk'
import { screenOf, useAtomIndex, useBaseOf, useChangeVersion, useEngine } from '../engine/EngineContext'
import { useSteadyRead } from '../engine/useSteadyRead'
import { useAppCurrency } from '../fields/hooks'
import { currencyText } from '../fields/texts'
import { useI18n, useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { WithheldColumns } from '../permissions/Withheld'
import { useAiPerson } from '../ai-person/AiPerson'
import { describeFilter, splitFilter, type ListSeed } from '../ai-person/filterSeed'
import { Cutter, tableRows } from '../ai-person/see'
import { ListExportMenu } from '../exports/actions'
import { FilterBar } from './FilterBar'
import { dependsOnToday, useBaseName, useColumns, useJoinFields } from './columns'
import { isSortable, toFilter, type FilterDraft } from './filters'
import { FIRST_RECORD_MARK } from './aiMarks'
import { NearBar } from './NearBar'
import { useToday } from './useToday'

const ENGINE_COLUMNS = ['id', 'created_at', 'updated_at', 'created_by', 'updated_by']
const PAGE_SIZE = 25

interface Props {
  screenId: string
  screen: ScreenDefinition
  /** Changes when something was saved or deleted right here: it is read again without waiting for the engine's notice. */
  refreshKey: number
  selectedId: number | null
  onSelect: (record: EngineRecord) => void
  onPage?: (page: RecordPage) => void
  /** Search, filter and order the AI asked for: they replace the list's own, which is read again from its first page. */
  seed?: ListSeed | null
  /** Finished reading with that seed (successfully or with an error). */
  onSeeded?: (key: number, ok: boolean) => void
  /** With a checkbox per row (an action button that chooses records); without it the list is the usual one. */
  selection?: { ids: ReadonlySet<number>; many: boolean; onChange: (ids: Set<number>) => void }
  /** The filters the list opens with (the screen's pending items); the user can remove them. */
  initialDrafts?: FilterDraft[]
  /** The search the list opens with. */
  initialSearch?: string
}

/** The declared list of a capture screen: columns, order, search, filters, totals and pages. */
export function RecordList({ screenId, screen, refreshKey, selectedId, onSelect, onPage, selection, initialDrafts, initialSearch, seed, onSeeded }: Props) {
  const { client, appId, grants, info, status } = useEngine()
  const limit = Math.min(PAGE_SIZE, status?.list_max_limit ?? Infinity)
  // When the user changes the permissions, the list is read again: what was reserved may come back (or go away).
  const grantsKey = useMemo(() => [...grants.denied].sort().join('|'), [grants])
  const { text, language } = useI18n()
  const t = useT()
  const baseOf = useBaseOf()
  const baseName = useBaseName()
  const today = useToday()
  const index = useAtomIndex()
  const currency = useAppCurrency()
  const fields = screen.fields ?? []
  const list = screen.list

  // The list must be re-read if its table changes or that of any screen it points to by relation.
  const relatedTables = useMemo(() => {
    const tables = new Set<string>()
    if (screen.table) tables.add(screen.table)
    for (const f of fields) {
      const target = f.relation ? screenOf(index.screens.get(f.relation.screen)) : null
      if (target?.table) tables.add(target.table)
    }
    return [...tables].sort()
  }, [screen.table, fields, index])
  const version = useChangeVersion(...relatedTables)
  // If the screen's file changes (a new field or column), the list is read again: the engine answers
  // with the current columns, and without this the open page would keep showing the old ones.
  const fileVersion = index.screens.get(screenId)?.fingerprint

  const [search, setSearch] = useState(initialSearch ?? '')
  const [debounced, setDebounced] = useState(initialSearch ?? '')
  const [drafts, setDrafts] = useState<FilterDraft[]>(initialDrafts ?? [])
  // Conditions of a seed that the filter bar cannot write: they are sent as they are and can be removed.
  const [rest, setRest] = useState<unknown[]>([])
  const [seeded, setSeeded] = useState(0)
  const [order, setOrder] = useState<string | undefined>(undefined)
  const [cursors, setCursors] = useState<string[]>([])
  const [near, setNear] = useState<Near | null>(null)
  const [tree, setTree] = useState(false)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const [page, setPage] = useState<RecordPage | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [loading, setLoading] = useState(true)
  const ticket = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const joinFields = useJoinFields(page?.join_columns)
  const filterFields = useMemo(() => [...fields, ...joinFields], [fields, joinFields])
  const fieldByName = useMemo(() => new Map(filterFields.map((f) => [f.name, f])), [filterFields])
  const locations = fields.filter((f) => baseName(f) === 'location' && !grants.deniedFields(screenId).includes(f.name))
  const baseOfField = useCallback((name: string) => (fieldByName.has(name) ? baseOf(fieldByName.get(name)!) : undefined), [fieldByName, baseOf])
  // If its field is denied or removed, the proximity is released: there is nowhere left to remove it.
  const nearLost = near !== null && !locations.some((f) => f.name === near.field)
  useEffect(() => {
    if (nearLost) setNear(null)
  }, [nearLost])
  const filter = useMemo(() => [...toFilter(drafts, baseOfField), ...rest], [drafts, rest, baseOfField])
  const cursor = cursors[cursors.length - 1]
  const filterKey = JSON.stringify(filter)
  const nearKey = JSON.stringify(near)
  const day = dependsOnToday(screen) ? today : undefined

  // A new seed takes precedence over what the list had, also when it comes empty.
  useEffect(() => {
    if (!seed) return
    const split = splitFilter(seed.filter ?? [], baseOfField)
    setSearch(seed.search ?? '')
    setDebounced((seed.search ?? '').trim())
    setDrafts(split.drafts)
    setRest(split.rest)
    setOrder(seed.order)
    // The seed does not ask for proximity, and proximity does not go together with an order.
    setNear(null)
    setCursors([])
    setSeeded(seed.key)
    // Only with a new seed: if the screen changes, whatever the user touched afterwards stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.key])
  const tellSeeded = useRef(onSeeded)
  tellSeeded.current = onSeeded

  const load = useCallback(async (alive: () => boolean) => {
    const mine = ++ticket.current
    try {
      const result = await client.listRecords(appId, screenId, { search: debounced || undefined, filter, order, limit, cursor, near: near ?? undefined, today: day })
      if (mine !== ticket.current || !alive()) return
      setPage(result)
      setError(null)
      onPage?.(result)
      if (seeded) tellSeeded.current?.(seeded, true)
    } catch (e) {
      if (mine !== ticket.current) return
      setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
      if (seeded) tellSeeded.current?.(seeded, false)
    } finally {
      if (mine === ticket.current) setLoading(false)
    }
    // `filter` goes by its text: a new array with the same content must not repeat the read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, appId, screenId, debounced, filterKey, order, cursor, nearKey, day, seeded, limit])

  // Another search, filter or order reads at once; change notices (which arrive often during a load or a
  // sync) do not stack reads: one at a time and at most one every `min_refetch_ms`.
  const changes = useMemo(() => ({}), [version, refreshKey, grantsKey, fileVersion])
  useSteadyRead(load, changes, info?.limits.min_refetch_ms ?? 250)

  // Another search, filter or order start from the first page.
  useEffect(() => setCursors([]), [debounced, filterKey, order, nearKey])

  const columns = page?.columns ?? list?.columns ?? []
  // Files are not declared columns (they are not sorted, filtered or searched): the list always shows them at the end.
  const fileColumns = fields.filter((f) => isFileFieldType(baseOf(f)) && !page?.denied_fields.includes(f.name))
  const { fieldOf, labelOf, withheldLabelOf, wraps, renderCell } = useColumns(screen, joinFields, today)
  const sortKey = (column: string) => (order === column ? `-${column}` : column)
  const sortState = (column: string): 'ascending' | 'descending' | 'none' => (order === column ? 'ascending' : order === `-${column}` ? 'descending' : 'none')
  const toggleSort = (column: string) => {
    // Ordering by a column and ordering by proximity do not go together: choosing one removes the other.
    setNear(null)
    setOrder(order === column ? `-${column}` : order === `-${column}` ? undefined : sortKey(column))
  }
  const pickNear = (next: Near | null) => {
    if (next) setOrder(undefined)
    setNear(next)
  }
  // What is exported is what is seen, in all its pages: with its files (by name), the proximity and today's date.
  const exported = {
    columns: columns.length > 0 ? [...columns, ...fileColumns.map((f) => f.name)] : undefined,
    search: debounced || undefined,
    filter: filter.length > 0 ? filter : undefined,
    order,
    near: near ?? undefined,
    today: day,
  }
  const canSort = (column: string) => !fieldOf(column) || isSortable(baseOf(fieldOf(column)!))
  // The tree is built over the page in view; without the field that points to the parent (or denied), it is not offered.
  const hierarchy = page?.hierarchy ?? null
  const asTree = tree && hierarchy !== null
  const rows = asTree ? treeOf(page?.records ?? [], hierarchy, collapsed) : (page?.records ?? []).map((record) => ({ record, level: 0, hasChildren: false }))
  const toggleRow = (id: number) => {
    const next = new Set(collapsed)
    if (!next.delete(id)) next.add(id)
    setCollapsed(next)
  }
  const distances = near ? page?.distances : undefined
  const unit = near?.radius?.unit ?? distanceUnit(navigator.language)

  // What the list says about itself when the AI asks what is on screen: what the user sees, trimmed.
  const { bridge } = useAiPerson()
  const section = useRef<HTMLElement>(null)
  const part = useRef({ report: () => null as ReturnType<Parameters<typeof bridge.registerList>[0]['report']> })
  part.current.report = () => {
    // While the layout is being arranged the list stays mounted, but it is not in view.
    if (!page || !section.current || section.current.closest('[hidden]')) return null
    const cutter = new Cutter()
    const shown = cutter.list([...columns, ...fileColumns.map((f) => f.name)], SEE_LIMITS.columns)
    return {
      screen: screenId,
      search: cutter.text(search, SEE_LIMITS.label),
      filter: filter.length > 0 ? (filter as never) : null,
      order: order ?? null,
      offset: cursors.length * PAGE_SIZE,
      total: page.total,
      columns: shown.map((name) => ({ name, label: cutter.text(labelOf(name), SEE_LIMITS.label) })),
      rows: tableRows(section.current, shown, cutter),
      cut: cutter.cut,
    }
  }
  useEffect(() => bridge.registerList(part.current), [bridge])

  // What is declared in the list that the engine does not send (a column or total over a denied field): it is named, not hidden.
  const declared = [...(list?.columns ?? []), ...(list?.totals ?? []), ...fields.filter((f) => isFileFieldType(baseOf(f))).map((f) => f.name)]
  const withheld = page ? [...new Set(declared.filter((c) => page.denied_fields.includes(c)))].map(withheldLabelOf) : []
  const totals = page ? Object.entries(page.totals) : []
  // The column that opens the record: the first one that is not the number (so the link says something) nor a link (which opens by itself).
  const isLink = (column: string) => fieldByName.has(column) && baseOf(fieldByName.get(column)!) === 'link'
  const openColumn = columns.find((c) => c !== 'id' && !isLink(c)) ?? columns.find((c) => c === 'id') ?? columns[0]

  return (
    <section className="record-list" ref={section} aria-label={text(screen.title)}>
      <div className="list-tools">
        {(list?.search?.length ?? 0) > 0 ? (
          <input
            className="control search"
            type="search"
            value={search}
            placeholder={t('list.search')}
            aria-label={t('list.search')}
            onChange={(e) => setSearch(e.target.value)}
          />
        ) : null}
        <FilterBar fields={filterFields} baseOf={baseOf} drafts={drafts} onChange={setDrafts} />
        {rest.length > 0 ? (
          <ul className="chips" aria-label={t('filter.asked')}>
            {rest.map((item, i) => (
              <li key={i}>
                <span>{describeFilter(item, labelOf, t)}</span>
                <button type="button" className="chip-remove" aria-label={t('filter.remove')} onClick={() => setRest(rest.filter((_, j) => j !== i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {locations.length > 0 ? <NearBar fields={locations} near={near} onChange={pickNear} /> : null}
        {hierarchy !== null ? (
          <button type="button" aria-pressed={tree} onClick={() => setTree(!tree)}>
            {t('list.tree')}
          </button>
        ) : null}
        {page ? <ListExportMenu screenId={screenId} body={exported} /> : null}
      </div>
      {error ? <EngineErrorNotice error={error} /> : null}
      <WithheldColumns titles={withheld} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {selection ? (
                <th scope="col" className="select-column">
                  {selection.many ? (
                    <input
                      type="checkbox"
                      aria-label={t('function.selectAll')}
                      checked={(page?.records.length ?? 0) > 0 && (page?.records ?? []).every((r) => selection.ids.has(r.id))}
                      onChange={(e) => {
                        const next = new Set(selection.ids)
                        for (const r of page?.records ?? []) e.target.checked ? next.add(r.id) : next.delete(r.id)
                        selection.onChange(next)
                      }}
                    />
                  ) : null}
                </th>
              ) : null}
              {columns.map((column) => (
                <th key={column} scope="col" aria-sort={sortState(column)}>
                  {canSort(column) ? (
                    <button type="button" className="sort" onClick={() => toggleSort(column)}>
                      {labelOf(column)}
                      <span aria-hidden="true">{sortState(column) === 'ascending' ? ' ▲' : sortState(column) === 'descending' ? ' ▼' : ''}</span>
                    </button>
                  ) : (
                    labelOf(column)
                  )}
                </th>
              ))}
              {fileColumns.map((f) => (
                <th key={f.name} scope="col">
                  {text(f.label)}
                </th>
              ))}
              {distances ? <th scope="col">{t('near.distance')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ record, level, hasChildren }, index) => (
              <tr key={record.id} className={record.id === selectedId ? 'selected' : undefined} data-level={asTree ? level : undefined}>
                {selection ? (
                  <td className="select-column">
                    <input
                      type="checkbox"
                      aria-label={t('function.selectRow', { id: record.id })}
                      checked={selection.ids.has(record.id)}
                      onChange={(e) => {
                        const next = new Set(selection.ids)
                        if (e.target.checked) next.add(record.id)
                        else next.delete(record.id)
                        selection.onChange(next)
                      }}
                    />
                  </td>
                ) : null}
                {columns.map((column) => (
                  <td
                    key={column}
                    data-column={column}
                    className={[ENGINE_COLUMNS.includes(column) ? 'engine-column' : '', wraps(column) ? 'wrap' : ''].filter(Boolean).join(' ') || undefined}
                    style={asTree && column === openColumn ? { paddingInlineStart: `${0.75 + level * 1.25}rem` } : undefined}
                  >
                    {asTree && column === openColumn ? (
                      hasChildren ? (
                        <button
                          type="button"
                          className="tree-toggle"
                          aria-expanded={!collapsed.has(record.id)}
                          aria-label={t(collapsed.has(record.id) ? 'list.expand' : 'list.collapse')}
                          onClick={() => toggleRow(record.id)}
                        >
                          <span aria-hidden="true">{collapsed.has(record.id) ? '▸' : '▾'}</span>
                        </button>
                      ) : (
                        <span className="tree-leaf" aria-hidden="true" />
                      )
                    ) : null}
                    {column === openColumn ? (
                      <button type="button" className="row-open" data-villapps-base={index === 0 ? FIRST_RECORD_MARK : undefined} onClick={() => onSelect(record)}>
                        {isLink(column) ? <bdi>{String(record[column] ?? `#${record.id}`)}</bdi> : renderCell(record, column)}
                      </button>
                    ) : (
                      renderCell(record, column)
                    )}
                    {locations.some((f) => f.name === column) && pointOf(record[column]) ? (
                      <button type="button" className="near-this" aria-label={t('near.this')} title={t('near.this')} onClick={() => pickNear({ field: column, ...pointOf(record[column])!, radius: near?.radius })}>
                        <span aria-hidden="true">◎</span>
                      </button>
                    ) : null}
                  </td>
                ))}
                {fileColumns.map((f) => (
                  <td key={f.name} data-column={f.name}>
                    {renderCell(record, f.name)}
                  </td>
                ))}
                {distances ? (
                  <td className="cell-number" data-column="distance">
                    {distances[String(record.id)] === undefined ? '' : distanceText(distances[String(record.id)]!, unit, language)}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && page && page.records.length === 0 ? <p className="muted empty">{t('list.empty')}</p> : null}
        {loading ? <p className="muted empty">{t('list.loading')}</p> : null}
      </div>
      <div className="list-footer">
        <span className="count">{page ? t('list.total', { total: page.total }) : ''}</span>
        {totals.length > 0 ? (
          <ul className="totals" aria-label={t('list.totals')}>
            {totals.map(([name, value]) => (
              <li key={name}>
                <span>{labelOf(name)}</span> <strong>{fieldByName.has(name) && baseOf(fieldByName.get(name)!) === 'currency' ? <bdi>{currencyText(value, currency, language)}</bdi> : value}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        <span className="pager">
          <button type="button" disabled={cursors.length === 0} onClick={() => setCursors((c) => c.slice(0, -1))}>
            {t('list.previous')}
          </button>
          <button type="button" disabled={!page?.next_cursor} onClick={() => page?.next_cursor && setCursors((c) => [...c, page.next_cursor!])}>
            {t('list.next')}
          </button>
        </span>
      </div>
    </section>
  )
}
