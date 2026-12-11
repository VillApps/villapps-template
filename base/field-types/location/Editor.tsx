import { useEffect, useRef, useState } from 'react'
import { EngineError, latinLocationInput, locationLiteral, locationText, MAP_CAPABILITY, mapLink, parseLocation } from '../../sdk'
import { useEngine } from '../../ui/src/engine/EngineContext'
import { hasCapability } from '../../ui/src/engine/useEngineRead'
import type { FieldEditorProps } from '../../ui/src/field-types'
import { ExternalLink } from '../../ui/src/fields/ExternalLink'
import { HereError, whereIAm } from '../../ui/src/fields/here'
import { useTyped } from '../../ui/src/fields/hooks'
import { useI18n } from '../../ui/src/i18n/I18n'
import { MapField } from '../../ui/src/map/MapField'

/** Coordinates typed by hand, "Use where I am" or the map: they change the form value and save nothing. */
export default function LocationEditor({ value, onChange, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const { t, language } = useI18n()
  const { client, info } = useEngine()
  const current = typeof value === 'string' ? value : ''
  const place = parseLocation(current)
  const input = useTyped(
    value,
    (v) => {
      const p = parseLocation(v)
      return p ? locationText(p, 6) : v
    },
    onChange,
  )
  const [focused, setFocused] = useState(false)
  const [searching, setSearching] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const hintId = `${inputId}-hint`
  const wrong = !focused && current.trim() !== '' && !place

  const here = async () => {
    setSearching(true)
    setProblem(null)
    try {
      const place = await whereIAm(client, info)
      if (!alive.current) return
      input.settle()
      onChange(place)
    } catch (error) {
      if (!alive.current) return
      setProblem(error instanceof HereError ? t(`field.location.${error.reason}`) : error instanceof EngineError ? error.message : String(error))
    } finally {
      if (alive.current) setSearching(false)
    }
  }

  return (
    <div className="location-editor">
      <input
        className="control"
        id={inputId}
        type="text"
        dir="ltr"
        autoComplete="off"
        placeholder={t('field.location.placeholder')}
        disabled={disabled}
        aria-invalid={invalid || wrong || undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(' ')}
        value={input.text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          // It is already a location: it is shown the way it is stored. If it is not, what was typed stays.
          if (place) input.settle()
        }}
        onChange={(e) => {
          const text = latinLocationInput(e.target.value)
          const p = parseLocation(text)
          // Typed text has no accuracy or time: those belong to a capture.
          input.type(text, text.trim() === '' ? '' : p ? locationLiteral({ ...p, accuracy: null, at: null }) : text)
        }}
      />
      {disabled ? null : (
        <button type="button" onClick={() => void here()} disabled={searching} aria-describedby={describedBy}>
          {t(searching ? 'field.location.searching' : 'field.location.here')}
        </button>
      )}
      {place ? (
        <ExternalLink link={mapLink(place)} className="button">
          {t('field.location.map')}
        </ExternalLink>
      ) : null}
      {hasCapability(info, MAP_CAPABILITY) ? (
        <MapField
          inputId={inputId}
          place={place}
          editable={!disabled}
          onPick={(point) => {
            input.settle()
            onChange(locationLiteral({ ...point, accuracy: null, at: null }))
          }}
        />
      ) : null}
      <div id={hintId} className="muted" aria-live="polite">
        {wrong ? <p>{t('field.location.invalid')}</p> : null}
        {place && place.accuracy !== null ? <p>{t('field.location.accuracy', { n: place.accuracy })}</p> : null}
        {place?.at ? <p>{t('field.location.at', { at: new Date(place.at).toLocaleString(language) })}</p> : null}
      </div>
      {problem ? (
        <div className="field-error" role="alert">
          <p>{problem}</p>
        </div>
      ) : null}
    </div>
  )
}
