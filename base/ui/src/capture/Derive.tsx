import { useState } from 'react'
import { derivedValues, turnedOn, type EngineRecord, type ScreenDefinition } from '../../../sdk'
import { keepFocus } from '../components/keepFocus'
import { screenOf, useAtomIndex, useBaseOf, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { may } from './allowed'
import { RecordForm } from './RecordForm'

/** A suggested record: from which screen and from which saved record. */
export interface Suggestion {
  derive: NonNullable<ScreenDefinition['derive']>
  saved: EngineRecord
}

/** The record a save suggests, if its checkbox was on and the page's user can create it. */
export function useSuggest() {
  const index = useAtomIndex()
  return (screen: ScreenDefinition, before: EngineRecord | null, saved: EngineRecord): Suggestion | null => {
    const { derive } = screen
    return derive && turnedOn(derive, before, saved) && may(index.screens.get(derive.screen), 'create') ? { derive, saved } : null
  }
}

/**
 * Another screen's form, already filled in, to adjust and save or discard. Nothing is saved until the user saves it,
 * and whatever is saved here does not suggest another record.
 */
export function DeriveDialog({ suggestion, onDone }: { suggestion: Suggestion; onDone: (savedId: number | null) => void }) {
  const { derive, saved } = suggestion
  const { grants } = useEngine()
  const { text } = useI18n()
  const t = useT()
  const index = useAtomIndex()
  const baseOf = useBaseOf()
  const entry = index.screens.get(derive.screen)
  const target = screenOf(entry)
  // The values are taken once: later changes to the source record do not overwrite what the user adjusted.
  const [prefill] = useState(() =>
    derivedValues(derive, saved, (name) => {
      const field = target?.fields?.find((f) => f.name === name)
      return field && !grants.deniedFields(entry!.id).includes(name) ? baseOf(field) : undefined
    }),
  )
  if (!entry || !target) return null
  const title = text(target.title)
  const heading = derive.title ? text(derive.title) : t('derive.title', { title })
  return (
    <div className="dialog-backdrop">
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onKeyDown={(e) => {
          keepFocus(e)
          // The Escape that cancels a composition is not meant for the dialog.
          if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229) onDone(null)
        }}
      >
        <p className="muted">{t('derive.note')}</p>
        <RecordForm
          screenId={entry.id}
          title={title}
          heading={heading}
          fields={target.fields ?? []}
          deniedFields={grants.deniedFields(entry.id)}
          prefill={prefill}
          closeLabel={t('derive.discard')}
          onSaved={(record) => onDone(record.id)}
          onClose={() => onDone(null)}
          focusSave
        />
      </div>
    </div>
  )
}
