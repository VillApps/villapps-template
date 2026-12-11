import type { EngineClient } from './client'
import { EngineError } from './errors'
import { readEventStream } from './sse'
import type { components } from './schema'
import type { EngineInfo, ErrorDetail } from './types'

type S = components['schemas']

// The devices of this machine (`devices.yaml`): the engine opens Bluetooth and the serial ports, and only the device that the
// field declares; the page names app, screen and field, and at most one of the names the engine offered it.

/** A value read: `value` is the literal that is saved; `display`, how it reads. `device` is data about the device, not an instruction. */
export type DeviceReading = S['DeviceReading']
export type DeviceState = S['DeviceState']

/** What `listenDevice` reports: how the connection is going and each value. */
export type DeviceEvent = { kind: 'state'; state: DeviceState } | { kind: 'reading'; reading: DeviceReading }

export interface DeviceField {
  screen: string
  field: string
  /** One of the names of a `device_ambiguous` rejection. */
  device?: string
}

const enc = encodeURIComponent
const path = (app: string, f: DeviceField) => `/v1/devices/apps/${enc(app)}/screens/${enc(f.screen)}/fields/${enc(f.field)}`

/** Does this engine read devices? (it announces it in `capabilities`). */
export const hasDevices = (info: Pick<EngineInfo, 'capabilities'>): boolean => info.capabilities.includes('devices')

/** Reads a value from the device that the field declares. It writes nothing: the page puts it in the form and the person saves. */
export async function readDevice(client: EngineClient, app: string, field: DeviceField, signal?: AbortSignal): Promise<DeviceReading> {
  const response = await client.request('POST', `${path(app, field)}/read`, { body: field.device ? { device: field.device } : {}, signal })
  return (await response.json()) as DeviceReading
}

/**
 * Listens to the device of a field with `mode: "listen"` until `signal` is aborted or the stream ends. A rejection midway
 * (`device_disconnected`, `device_timeout`…) is thrown as `EngineError`.
 */
export async function* listenDevice(client: EngineClient, app: string, field: DeviceField, signal?: AbortSignal): AsyncGenerator<DeviceEvent> {
  const query = field.device ? `?device=${enc(field.device)}` : ''
  const response = await client.request('GET', `${path(app, field)}/listen${query}`, { headers: { Accept: 'text/event-stream' }, signal })
  if (!response.body) throw new EngineError(response.status, 'unexpected_response', 'El motor contestó sin flujo.')
  for await (const event of readEventStream(response.body)) {
    if (event.event === 'state') yield { kind: 'state', state: event.data as DeviceState }
    else if (event.event === 'reading') yield { kind: 'reading', reading: event.data as DeviceReading }
    else if (event.event === 'error') {
      const detail = event.data as ErrorDetail
      throw new EngineError(409, 'conflict', detail.message, [detail])
    }
  }
}

/** Where this machine is: `value` is the literal of a `location` field; `at`, when the system took it. */
export type DeviceLocation = S['DeviceLocation']

/** The location of this machine through the engine (on Mac, the window does not have it). `devices_unavailable`: this engine does not provide it. */
export async function readDeviceLocation(client: EngineClient, signal?: AbortSignal): Promise<DeviceLocation> {
  const response = await client.request('POST', '/v1/devices/location', { signal })
  return (await response.json()) as DeviceLocation
}

/** The rule with which the engine could not handle a device (`device_not_found`, `device_ambiguous`…), or `null`. */
export function deviceRule(error: unknown): string | null {
  return error instanceof EngineError ? (error.details[0]?.rule ?? null) : null
}

/** The names among which the person chooses when the rejection is `device_ambiguous`; empty otherwise. */
export function deviceOptions(error: unknown): string[] {
  if (deviceRule(error) !== 'device_ambiguous') return []
  return (error as EngineError).details.find((d) => d.rule === 'device_ambiguous')?.options ?? []
}
