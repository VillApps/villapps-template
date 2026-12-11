import { useState } from 'react'
import { useT } from '../../ui/src/i18n/I18n'
import { useRelationOptions } from '../../ui/src/relations'
import type { FieldEditorProps } from '../../ui/src/field-types'
import type { RelationValue } from '../../sdk'

export default function MultiRelationEditor({ field, value, original, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const [search, setSearch] = useState('')
  const { options, loading, error } = useRelationOptions(field.relation, search)
  const selected = Array.isArray(value) ? (value as number[]) : []
  const labels = new Map<number, string>()
  if (Array.isArray(original)) for (const item of original as RelationValue[]) labels.set(item.id, item.label ?? `#${item.id}`)
  for (const option of options) labels.set(option.id, option.label)
  const toggle = (id: number) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  return (
    <div className="relation-editor" id={inputId} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
      {selected.length > 0 ? (
        <ul className="chips" aria-label={t('field.multi.selected')}>
          {selected.map((id) => (
            <li key={id}>
              <span>{labels.get(id) ?? `#${id}`}</span>
              <button type="button" className="chip-remove" disabled={disabled} aria-label={t('field.multi.remove', { label: labels.get(id) ?? `#${id}` })} onClick={() => toggle(id)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        className="control"
        type="search"
        value={search}
        disabled={disabled}
        placeholder={t('field.relation.search')}
        aria-label={t('field.relation.search')}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="options">
        {options.map((option) => (
          <li key={option.id}>
            <label>
              <input type="checkbox" disabled={disabled} checked={selected.includes(option.id)} onChange={() => toggle(option.id)} /> {option.label}
            </label>
          </li>
        ))}
      </ul>
      {loading ? <span className="muted">{t('field.relation.loading')}</span> : null}
      {error ? <span className="field-error" role="alert">{error.message}</span> : null}
    </div>
  )
}
