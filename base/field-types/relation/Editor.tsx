import { useState } from 'react'
import { useT } from '../../ui/src/i18n/I18n'
import { useRelationOptions } from '../../ui/src/relations'
import type { FieldEditorProps } from '../../ui/src/field-types'
import type { RelationValue } from '../../sdk'

export default function RelationEditor({ field, value, original, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const [search, setSearch] = useState('')
  const { options, loading, error } = useRelationOptions(field.relation, search)
  const id = typeof value === 'number' ? value : null
  const originalValue = original && !Array.isArray(original) && typeof original === 'object' ? (original as RelationValue) : null
  // The chosen record may not be among the first results: it is kept with its label.
  const known = id === null ? undefined : options.find((o) => o.id === id)
  const selectedLabel = id === null ? '' : (known?.label ?? (originalValue?.id === id ? (originalValue.label ?? `#${id}`) : `#${id}`))
  const shown = id !== null && !known ? [{ id, label: selectedLabel }, ...options] : options
  return (
    <div className="relation-editor">
      <input
        className="control"
        type="search"
        value={search}
        disabled={disabled}
        placeholder={t('field.relation.search')}
        aria-label={t('field.relation.search')}
        onChange={(e) => setSearch(e.target.value)}
      />
      <select
        className="control"
        id={inputId}
        value={id === null ? '' : String(id)}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      >
        <option value="">{t('field.relation.none')}</option>
        {shown.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {loading ? <span className="muted">{t('field.relation.loading')}</span> : null}
      {error ? <span className="field-error" role="alert">{error.message}</span> : null}
    </div>
  )
}
