import { deviceRule, hasDevices, literalTime, locationLiteral, readDeviceLocation, type EngineClient, type EngineInfo } from '../../../sdk'

/** Why the browser's location did not arrive (`field.location.<reason>` is its text). */
export class HereError extends Error {
  constructor(readonly reason: 'denied' | 'no_signal' | 'unavailable') {
    super(reason)
    this.name = 'HereError'
  }
}

function fromBrowser(): Promise<string> {
  const geolocation = globalThis.navigator?.geolocation as Geolocation | undefined
  if (!geolocation) return Promise.reject(new HereError('unavailable'))
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(
      (p) => resolve(locationLiteral({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: literalTime(new Date(p.timestamp)) })),
      (e) => reject(new HereError(e.code === e.PERMISSION_DENIED ? 'denied' : 'no_signal')),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    )
  })
}

/**
 * Where this machine is, as saved in a `location` field: through the engine if it reads devices (on Mac the window has no location); if it answers that here it does not
 * provide it (`devices_unavailable`) or it does not read devices, through the browser. Any other engine rejection is reported as is.
 */
export async function whereIAm(client: EngineClient, info: EngineInfo | null): Promise<string> {
  if (!info || !hasDevices(info)) return fromBrowser()
  try {
    return (await readDeviceLocation(client)).value
  } catch (error) {
    if (deviceRule(error) !== 'devices_unavailable') throw error
    return fromBrowser()
  }
}
