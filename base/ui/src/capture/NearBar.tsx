import { useEffect, useRef, useState, type FormEvent } from 'react'
import { EngineError, hasDevices, NEAR_RADII, distanceUnit, parseLocation, type FieldRule, type Near } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { HereError, whereIAm } from '../fields/here'
import { useI18n, useT } from '../i18n/I18n'

interface Props {
  /** The location fields of the screen that the caller can see. */
  fields: FieldRule[]
  near: Near | null
  onChange: (near: Near | null) => void
}

/**
 * The «near» filter: a point from where the user is (only when they ask for it), or typed in, and the radius. The point
 * goes in the list read and is not saved.
 */
export function NearBar({ fields, near, onChange }: Props) {
  const t = useT()
  const { text, language } = useI18n()
  const [open, setOpen] = useState(false)
  const [field, setField] = useState(fields[0]!.name)
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [bad, setBad] = useState(false)
  const { client, info } = useEngine()
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // Each time one is requested, closed or another point is applied, the answer that was on its way stops being valid.
  const turn = useRef(0)
  useEffect(
    () => () => {
      turn.current += 1
    },
    [],
  )
  const stop = () => {
    turn.current += 1
    setAsking(false)
    setProblem(null)
  }
  const unit = distanceUnit(navigator.language)

  const use = (point: { lat: number; lng: number }) => {
    onChange({ field: fields.some((f) => f.name === field) ? field : fields[0]!.name, ...point, radius: near?.radius })
    setOpen(false)
    setBad(false)
    stop()
  }
  // The same help as a location field's editor: the engine, or the browser where the engine does not provide it.
  const here = async () => {
    stop()
    const mine = turn.current
    setAsking(true)
    try {
      const point = parseLocation(await whereIAm(client, info))
      if (!point) throw new HereError('no_signal')
      if (mine === turn.current) use({ lat: point.lat, lng: point.lng })
    } catch (error) {
      if (mine !== turn.current) return
      setAsking(false)
      setProblem(error instanceof HereError ? t(error.reason === 'unavailable' ? 'field.location.unavailable' : `near.${error.reason}`) : error instanceof EngineError ? error.message : String(error))
    }
  }
  const typed = (event: FormEvent) => {
    event.preventDefault()
    const point = { lat: Number(lat), lng: Number(lng) }
    const fits = lat.trim() !== '' && lng.trim() !== '' && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180
    setBad(!fits)
    if (fits) use(point)
  }

  if (near) {
    const at = (n: number) => String(Math.round(n * 1e4) / 1e4)
    return (
      <div className="near-bar">
        <span className="near-chip">
          {t('near.chip', { lat: at(near.lat), lng: at(near.lng) })}
          <button type="button" className="chip-remove" aria-label={t('near.remove')} onClick={() => onChange(null)}>
            ×
          </button>
        </span>
        <label>
          {t('near.radius')}{' '}
          <select
            className="control"
            value={near.radius ? String(near.radius.value) : ''}
            onChange={(e) => {
              const { radius: _, ...point } = near
              onChange(e.target.value === '' ? point : { ...point, radius: { value: Number(e.target.value) as (typeof NEAR_RADII)[number], unit } })
            }}
          >
            <option value="">{t('near.radius.none')}</option>
            {NEAR_RADII.map((r) => (
              <option key={r} value={r}>
                {new Intl.NumberFormat(language).format(r)} {near.radius?.unit ?? unit}
              </option>
            ))}
          </select>
        </label>
      </div>
    )
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}>
        {t('near.open')}
      </button>
    )
  }
  return (
    <form className="near-bar" aria-label={t('near.open')} onSubmit={typed} noValidate>
      {fields.length > 1 ? (
        <select className="control" aria-label={t('filter.field')} value={field} onChange={(e) => setField(e.target.value)}>
          {fields.map((f) => (
            <option key={f.name} value={f.name}>
              {text(f.label)}
            </option>
          ))}
        </select>
      ) : null}
      {'geolocation' in navigator || (info && hasDevices(info)) ? (
        <button type="button" disabled={asking} onClick={() => void here()}>
          {asking ? t('near.asking') : t('near.me')}
        </button>
      ) : null}
      <input className="control near-number" inputMode="decimal" placeholder={t('near.lat')} aria-label={t('near.lat')} value={lat} onChange={(e) => setLat(e.target.value)} />
      <input className="control near-number" inputMode="decimal" placeholder={t('near.lng')} aria-label={t('near.lng')} value={lng} onChange={(e) => setLng(e.target.value)} />
      <button type="submit" className="primary">
        {t('filter.add')}
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false)
          stop()
        }}
      >
        {t('form.cancel')}
      </button>
      {bad ? (
        <span className="field-error" role="alert">
          {t('near.bad')}
        </span>
      ) : null}
      {problem ? (
        <span className="field-error" role="alert">
          {problem}
        </span>
      ) : null}
    </form>
  )
}
