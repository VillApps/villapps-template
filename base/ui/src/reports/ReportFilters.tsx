import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { isPermissionDenied } from '../../../sdk'
import { useQuery } from '../engine/useQuery'
import { useT } from '../i18n/I18n'
import { keyOf, missingColumns } from './data'
import { defaultValues, filtersProblem, keyOfFilter, periodEnds, presetsOf, problemOf, type FilterValues } from './filters'
import { MissingColumns, QueryProblem, Truncated } from './pieces'
import type { ChoiceFilter, Formatter, PeriodFilter, ReportFilter } from './types'

// The report's filter bar: one control per filter, with its label always in view. What is chosen applies
// at once; what is typed, when typing stops or with Enter. What cannot be used is reported by the control and
// does not reach any query.

/** How long to wait after the last key. */
export const TYPING_MS = 500

export interface FilterBar {
  values: FilterValues
  applied: FilterValues
  set: (patch: FilterValues, typed?: boolean) => void
  apply: () => void
  /** Drops what was chosen in a control that cannot be shown: goes back to what the report declares. */
  drop: (param: string) => void
  reset: () => void
  changed: boolean
  problem: string | null
  /** How what was chosen reads in each option, by parameter. */
  chosen: Record<string, string>
  nameChosen: (param: string, label: string) => void
}

const same = (a: FilterValues, b: FilterValues) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? '') === (b[k] ?? ''))

const keysOf = (filters: ReportFilter[] | undefined) => new Set((filters ?? []).map(keyOfFilter))
/** The control of a saved value (`<key>` or `<key>::preset`). */
const ownerOf = (key: string) => key.split('::')[0]!

export function useReportFilters(filters: ReportFilter[] | undefined, declared: Set<string> | null): FilterBar {
  const [values, setValues] = useState<FilterValues>(() => defaultValues(filters ?? []))
  const [applied, setApplied] = useState(values)
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const nameChosen = useCallback((param: string, label: string) => setChosen((old) => (old[param] === label ? old : { ...old, [param]: label })), [])
  // The declaration changed with the report open: a new filter brings what it declares and one that is gone leaves; what
  // was chosen in the others stays.
  const known = useRef(keysOf(filters))
  useEffect(() => {
    const now = keysOf(filters)
    const before = known.current
    known.current = now
    const fresh = defaultValues((filters ?? []).filter((f) => !before.has(keyOfFilter(f))))
    const gone = [...before].filter((k) => !now.has(k))
    if (Object.keys(fresh).length === 0 && gone.length === 0) return
    const merge = (old: FilterValues) => ({ ...fresh, ...Object.fromEntries(Object.entries(old).filter(([k]) => now.has(ownerOf(k)))) })
    setValues(merge)
    setApplied(merge)
  }, [filters])
  const drop = useCallback((param: string) => {
    const declaredValue = defaultValues(filters ?? [])[param] ?? ''
    const back = (old: FilterValues) => ((old[param] ?? '') === declaredValue ? old : { ...old, [param]: declaredValue })
    setValues(back)
    setApplied(back)
  }, [filters])
  useEffect(() => {
    if (values === applied) return
    const timer = setTimeout(() => setApplied(values), TYPING_MS)
    return () => clearTimeout(timer)
  }, [values, applied])
  return {
    values,
    applied,
    set: (patch, typed = false) => {
      const next = { ...values, ...patch }
      setValues(next)
      if (!typed) setApplied(next)
    },
    apply: () => setApplied(values),
    drop,
    reset: () => {
      const next = defaultValues(filters ?? [])
      setValues(next)
      setApplied(next)
    },
    changed: !same(values, defaultValues(filters ?? [])),
    problem: filters?.length ? filtersProblem(filters, declared) : null,
    chosen,
    nameChosen,
  }
}

export function ReportFilters({ filters, bar, format }: { filters: ReportFilter[]; bar: FilterBar; format: Formatter }) {
  const t = useT()
  const active = filters.filter((f) => !problemOf(f, bar.applied, format) && (f.type === 'period' ? Object.values(periodEnds(f, bar.applied, format)).some(Boolean) : (bar.applied[f.param] ?? '').trim() !== '')).length
  return (
    <form
      className="report-filters"
      role="search"
      aria-label={t('report.filters')}
      onSubmit={(e) => {
        e.preventDefault()
        bar.apply()
      }}
    >
      {filters.map((f) => <Control key={keyOfFilter(f)} filter={f} bar={bar} format={format} />)}
      <div className="report-filters-end">
        <button type="button" disabled={!bar.changed} onClick={bar.reset}>{t('report.filters.reset')}</button>
        <span className="sr-only" role="status">{active > 0 ? t('report.filters.active', { n: active }) : ''}</span>
      </div>
    </form>
  )
}

function Control({ filter, bar, format }: { filter: ReportFilter; bar: FilterBar; format: Formatter }) {
  const t = useT()
  const id = useId()
  const label = format.text(filter.label)
  if (filter.type === 'period') return <Period filter={filter} bar={bar} format={format} />
  if (filter.type === 'choice') return <Choice filter={filter} bar={bar} format={format} />
  const value = bar.values[filter.param] ?? ''
  const problem = problemOf(filter, bar.values, format)
  let control: ReactNode
  if (filter.type === 'boolean') {
    control = (
      <select id={id} className="control" value={value} onChange={(e) => bar.set({ [filter.param]: e.target.value })}>
        <option value="">{t('report.filters.all')}</option>
        <option value="true">{t('field.boolean.yes')}</option>
        <option value="false">{t('field.boolean.no')}</option>
      </select>
    )
  } else {
    control = (
      <input
        id={id}
        className="control"
        type={filter.type === 'date' ? 'date' : 'text'}
        inputMode={filter.type === 'number' ? 'decimal' : undefined}
        dir={filter.type === 'text' ? 'auto' : undefined}
        value={value}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-p` : undefined}
        onChange={(e) => bar.set({ [filter.param]: e.target.value }, filter.type !== 'date')}
      />
    )
  }
  return (
    <div className="report-filter">
      <label htmlFor={id}>{label}</label>
      {control}
      {problem ? <p id={`${id}-p`} className="field-error">{t(`report.filters.${problem}`)}</p> : null}
    </div>
  )
}

function Period({ filter, bar, format }: { filter: PeriodFilter; bar: FilterBar; format: Formatter }) {
  const t = useT()
  const id = useId()
  const key = keyOfFilter(filter)
  const label = format.text(filter.label)
  const presets = presetsOf(filter)
  const preset = bar.values[`${key}::preset`] ?? ''
  const ends = periodEnds(filter, bar.values, format)
  const problem = problemOf(filter, bar.values, format)
  const custom = !preset && (ends.from !== '' || ends.to !== '')
  // With time, a named period is whole days: its two controls show the start and the last minute.
  const shown = (end: 'from' | 'to') => (filter.time && /^\d{4}-\d{2}-\d{2}$/.test(ends[end]) ? `${ends[end]}T${end === 'from' ? '00:00' : '23:59'}` : ends[end])
  // Typing an endpoint starts from what is being viewed: the named period becomes its two dates.
  const edit = (end: 'from' | 'to', v: string) => bar.set({ [`${key}::preset`]: '', [`${key}::from`]: ends.from, [`${key}::to`]: ends.to, [`${key}::${end}`]: v })
  const input = (end: 'from' | 'to') => (
    <input
      key={end}
      className="control"
      type={filter.time ? 'datetime-local' : 'date'}
      aria-label={t(`report.filters.${end}`, { what: label })}
      value={shown(end)}
      aria-invalid={problem ? true : undefined}
      aria-describedby={problem ? `${id}-p` : undefined}
      onChange={(e) => edit(end, e.target.value)}
    />
  )
  return (
    <fieldset className="report-filter report-filter-period">
      <legend>{label}</legend>
      <div className="report-filter-row">
        {presets.length ? (
          <select
            className="control"
            aria-label={label}
            value={preset || (custom ? 'custom' : '')}
            onChange={(e) => {
              if (e.target.value !== 'custom') bar.set({ [`${key}::preset`]: e.target.value, [`${key}::from`]: '', [`${key}::to`]: '' })
            }}
          >
            <option value="">{t('report.filters.any_date')}</option>
            {presets.map((p) => <option key={p} value={p}>{t(`report.period.${p}`)}</option>)}
            {custom ? <option value="custom">{t('report.filters.custom')}</option> : null}
          </select>
        ) : null}
        {filter.from ? input('from') : null}
        {filter.to ? input('to') : null}
      </div>
      {problem ? <p id={`${id}-p`} className="field-error">{t(`report.filters.${problem}`)}</p> : null}
    </fieldset>
  )
}

function Choice({ filter, bar, format }: { filter: ChoiceFilter; bar: FilterBar; format: Formatter }) {
  const declared = (filter.choices ?? []).map((c) => (typeof c === 'object' ? { value: String(c.value), label: format.text(c.label) } : { value: String(c), label: String(c) }))
  if (filter.options && !filter.choices) return <QueriedChoice filter={filter} options={filter.options} bar={bar} format={format} />
  return <ChoiceSelect filter={filter} bar={bar} format={format} choices={declared} />
}

/** The options come from a query: if it cannot be read, the control says so instead of staying empty. */
function QueriedChoice({ filter, options, bar, format }: { filter: ChoiceFilter; options: NonNullable<ChoiceFilter['options']>; bar: FilterBar; format: Formatter }) {
  const { data, records, error, refetch } = useQuery(options.query, options.params)
  const missing = data ? missingColumns([options.column, options.label], data.columns.map((c) => c.name)) : []
  // Without a control in view nobody could remove what was chosen: it goes back to what the report declares, which stays in view
  // with its value (its label came from the query). A failure that can be retried keeps what was chosen.
  const closed = (error !== null && isPermissionDenied(error)) || missing.length > 0 || data?.truncated === true
  const value = bar.values[filter.param] ?? ''
  const declared = filter.default === undefined ? '' : String(filter.default)
  const { drop, nameChosen } = bar
  // Without the query in view (closed, loading, or the option no longer comes out in it), the value is shown by its name from `values`.
  const nameOf = (v: string) => format.name(options.column, v) ?? v
  const declaredName = nameOf(declared)
  useEffect(() => {
    if (!closed) return
    if (value !== declared) drop(filter.param)
    nameChosen(filter.param, declaredName)
  }, [closed, value, declared, declaredName, drop, nameChosen, filter.param])
  const shown = closed ? declaredName : value && (bar.chosen[filter.param] ?? nameOf(value))
  if (error || missing.length || data?.truncated) {
    return (
      <div className="report-filter" role="group" aria-label={format.text(filter.label)} data-withheld={error && isPermissionDenied(error) ? 'true' : undefined}>
        <span className="report-filter-label">{format.text(filter.label)}{shown ? <>: <bdi>{shown}</bdi></> : null}</span>
        {error ? <QueryProblem error={error} onRetry={refetch} /> : missing.length ? <MissingColumns columns={missing} query={options.query} /> : <Truncated query={options.query} />}
      </div>
    )
  }
  const labels = new Map<string, string>()
  const shownColumn = options.label ?? options.column
  const type = data?.columns.find((c) => c.name === shownColumn)?.type
  for (const row of records) {
    const key = keyOf(row[options.column])
    if (key !== null && !labels.has(key)) labels.set(key, format.cell(row[shownColumn], type, shownColumn))
  }
  // Without a label column, in the language's order; with it, in the order the query gives them.
  const choices = [...labels].map(([value, label]) => ({ value, label }))
  if (!options.label) choices.sort((a, b) => format.compare(a.value, b.value))
  return <ChoiceSelect filter={filter} bar={bar} format={format} choices={choices} loading={!data} nameOf={nameOf} />
}

function ChoiceSelect({ filter, bar, format, choices, loading = false, nameOf = (v) => v }: { filter: ChoiceFilter; bar: FilterBar; format: Formatter; choices: Array<{ value: string; label: string }>; loading?: boolean; nameOf?: (value: string) => string }) {
  const t = useT()
  const id = useId()
  const value = bar.values[filter.param] ?? ''
  // What was chosen that is no longer among the options is still seen: it keeps filtering.
  const lost = value !== '' && !choices.some((c) => c.value === value)
  const label = choices.find((c) => c.value === value)?.label ?? nameOf(value)
  const { nameChosen } = bar
  useEffect(() => nameChosen(filter.param, label), [nameChosen, filter.param, label])
  return (
    <div className="report-filter">
      <label htmlFor={id}>{format.text(filter.label)}</label>
      <select id={id} className="control" value={value} aria-busy={loading || undefined} onChange={(e) => bar.set({ [filter.param]: e.target.value })}>
        <option value="">{t('report.filters.all')}</option>
        {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        {lost ? <option value={value}>{nameOf(value)}</option> : null}
      </select>
    </div>
  )
}
