import { useState } from 'react'
import { VALIDITY_VALUES, type BaseFieldType, type FieldRule } from '../../../sdk'
import { useI18n, useT } from '../i18n/I18n'
import { isFilterable, needsValue, operatorsOf, OPERATORS, type FilterDraft } from './filters'

interface Props {
  fields: FieldRule[]
  baseOf: (field: FieldRule) => BaseFieldType
  drafts: FilterDraft[]
  onChange: (drafts: FilterDraft[]) => void
}

/** Filters the user adds to the list, besides the fixed one the screen declares (combined with AND). */
export function FilterBar({ fields, baseOf, drafts, onChange }: Props) {
  const t = useT()
  const { text } = useI18n()
  const filterable = fields.filter((f) => isFilterable(baseOf(f)))
  const [open, setOpen] = useState(false)
  const [field, setField] = useState(filterable[0]?.name ?? '')
  const current = filterable.find((f) => f.name === field)
  const base = current ? baseOf(current) : 'text'
  const [op, setOp] = useState('')
  const [value, setValue] = useState('')
  const [value2, setValue2] = useState('')
  const operators = current ? operatorsOf(current, base) : OPERATORS[base]
  const operator = operators.includes(op) ? op : (operators[0] ?? '')

  const labelOf = (name: string) => {
    const f = fields.find((x) => x.name === name)
    return f ? text(f.label) : name
  }
  const add = () => {
    if (!current) return
    onChange([...drafts, { field: current.name, op: operator, value: operator === 'validity' ? value || VALIDITY_VALUES[0] : value, value2 }])
    setValue('')
    setValue2('')
    setOpen(false)
  }

  const valueInput = (current2: string, set: (v: string) => void, label: string) => {
    if (operator === 'validity') {
      return (
        <select className="control" aria-label={label} value={current2 || VALIDITY_VALUES[0]} onChange={(e) => set(e.target.value)}>
          {VALIDITY_VALUES.map((v) => (
            <option key={v} value={v}>
              {t(`validity.${v}`)}
            </option>
          ))}
        </select>
      )
    }
    if (base === 'choice') {
      return (
        <select className="control" aria-label={label} value={current2} onChange={(e) => set(e.target.value)}>
          <option value="" />
          {(current?.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )
    }
    if (base === 'boolean') {
      return (
        <select className="control" aria-label={label} value={current2 || 'true'} onChange={(e) => set(e.target.value)}>
          <option value="true">{t('field.boolean.yes')}</option>
          <option value="false">{t('field.boolean.no')}</option>
        </select>
      )
    }
    const type = base === 'date' ? 'date' : 'text'
    return <input className="control" type={type} aria-label={label} value={current2} onChange={(e) => set(e.target.value)} />
  }

  return (
    <div className="filter-bar">
      {drafts.length > 0 ? (
        <ul className="chips" aria-label={t('filter.active')}>
          {drafts.map((d, i) => (
            <li key={i}>
              <span>
                {labelOf(d.field)} {t(`op.${d.op}`)}
                {needsValue(d.op) ? ` ${d.op === 'validity' ? t(`validity.${d.value}`) : d.value}${d.op === 'between' ? ` – ${d.value2}` : ''}` : ''}
              </span>
              <button type="button" className="chip-remove" aria-label={t('filter.remove')} onClick={() => onChange(drafts.filter((_, j) => j !== i))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <div className="filter-new" role="group" aria-label={t('filter.new')}>
          <select className="control" aria-label={t('filter.field')} value={field} onChange={(e) => {
              setField(e.target.value)
              if (operator === 'validity') setValue('')
            }}>
            {filterable.map((f) => (
              <option key={f.name} value={f.name}>
                {text(f.label)}
              </option>
            ))}
          </select>
          <select className="control" aria-label={t('filter.operator')} value={operator} onChange={(e) => {
              setOp(e.target.value)
              // What was typed for another condition is not valid for validity, nor the other way around.
              if (e.target.value === 'validity' || operator === 'validity') setValue('')
            }}>
            {operators.map((o) => (
              <option key={o} value={o}>
                {t(`op.${o}`)}
              </option>
            ))}
          </select>
          {needsValue(operator) ? valueInput(value, setValue, t('filter.value')) : null}
          {operator === 'between' ? valueInput(value2, setValue2, t('filter.value2')) : null}
          <button type="button" className="primary" onClick={add}>
            {t('filter.add')}
          </button>
          <button type="button" onClick={() => setOpen(false)}>
            {t('form.cancel')}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} disabled={filterable.length === 0}>
          {t('filter.new')}
        </button>
      )}
    </div>
  )
}
