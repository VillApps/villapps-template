import { lazy, Suspense, useEffect, useState } from 'react'
import { ErrorBoundary } from '../ErrorBoundary'
import { useT } from '../i18n/I18n'
import { useMapBackground } from './background'
import type { MapPoint } from './MapCanvas'
import './map.css'

// MapLibre is heavy: it goes in its own chunk and only whoever views a map downloads it. From `MapCanvas` only types come in here.
const MapCanvas = lazy(() => import('./MapCanvas'))

interface Props {
  inputId: string
  place: MapPoint | null
  /** Without permission to change the field, the map pans and zooms but does not set a point. */
  editable: boolean
  onPick: (point: MapPoint) => void
}

/** The map of a `location` field: the point over the background if the person accepted it, or over the empty box saying why. */
export function MapField({ inputId, place, editable, onPick }: Props) {
  const t = useT()
  const { background, accept, notNow, accepting, problem } = useMapBackground()
  const [canvasFailed, setCanvasFailed] = useState(false)
  const [styleFailed, setStyleFailed] = useState(false)
  const see = background.step === 'see' ? background : null
  const message =
    canvasFailed ? 'no_canvas'
    : see ? (styleFailed ? 'unreachable' : null)
    : background.step === 'off' || background.step === 'failed' ? background.step
    : background.step === 'not-now' ? 'not_now'
    : null
  return (
    <div className="map-box" data-map={background.step}>
      {canvasFailed ? (
        // Without a canvas (no WebGL, or the chunk did not arrive) the point is still shown, over the empty box.
        place ? <span className="map-point map-point-alone" data-map-marker /> : null
      ) : (
        <ErrorBoundary name="map" fallback={() => <Failed onFailed={() => setCanvasFailed(true)} />}>
          <Suspense fallback={null}>
            <MapCanvas
              inputId={inputId}
              place={place}
              editable={editable}
              onPick={onPick}
              styleUrl={see?.styleUrl ?? null}
              host={see?.host ?? null}
              onCanvasFailed={() => setCanvasFailed(true)}
              onStyleFailed={setStyleFailed}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {message ? (
        <p className="map-message" role="status" data-map-message={message}>
          {t(`map.${message}`)}
        </p>
      ) : null}
      {background.step === 'notice' && !canvasFailed ? (
        <div className="map-notice">
          <p>{t('map.notice', { name: background.name })}</p>
          {problem ? (
            <p className="map-problem" role="alert">
              {t('map.accept_failed')}
            </p>
          ) : null}
          <div>
            <button type="button" className="primary" disabled={accepting} onClick={accept}>
              {t('map.notice.see')}
            </button>
            <button type="button" disabled={accepting} onClick={notNow}>
              {t('map.notice.not_now')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Failed({ onFailed }: { onFailed: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(onFailed, [])
  return null
}
