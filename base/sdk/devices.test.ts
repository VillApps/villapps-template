import { describe, expect, it } from 'vitest'
import { atomEntry } from '../testing/fixtures'
import { FakeEngine } from '../testing/fake-engine'
import { deviceOptions, deviceRule, hasDevices, listenDevice, readDevice, readDeviceLocation, type DeviceEvent } from '.'

const SCREEN = 'app.lab'
function engine() {
  const fake = new FakeEngine()
  fake.atoms.push(
    atomEntry({
      kind: 'screen', id: SCREEN, ref: 'screen:app.lab',
      definition: {
        kind: 'screen', id: SCREEN, title: 'Lab', table: 'lab',
        fields: [
          { name: 'weight', label: 'W', type: 'serial', mode: 'read', format: 'number', unit: 'kg' },
          { name: 'temp', label: 'T', type: 'bluetooth', mode: 'listen', format: 'float32' },
          { name: 'name', label: 'N', type: 'text' },
        ],
      } as never,
    }),
  )
  return { fake, client: fake.client('en') }
}
const READING = { value: '12.5,2026-11-28T10:00:00Z,aparato,u=kg', display: '12.5 kg' }

describe('devices', () => {
  it('reads a value; with several devices the rejection carries their names and is repeated with one', async () => {
    const { fake, client } = engine()
    fake.devices.define(SCREEN, 'weight', { names: ['Scale A', 'Scale B'], answer: READING })
    const error = await readDevice(client, fake.appId, { screen: SCREEN, field: 'weight' }).catch((e: unknown) => e)
    expect(deviceRule(error)).toBe('device_ambiguous')
    expect(deviceOptions(error)).toEqual(['Scale A', 'Scale B'])
    expect(await readDevice(client, fake.appId, { screen: SCREEN, field: 'weight', device: 'Scale B' })).toMatchObject({ ...READING, device: 'Scale B' })
    expect(fake.requests.at(-1)!.body).toEqual({ device: 'Scale B' })
  })

  it('each rejection arrives with its rule; a field that is not a device one too', async () => {
    const { fake, client } = engine()
    for (const rule of ['devices_unavailable', 'device_no_permission', 'device_busy', 'device_timeout', 'device_reading_invalid', 'devices_local_only']) {
      fake.devices.define(SCREEN, 'weight', { answer: { rule } })
      const error = await readDevice(client, fake.appId, { screen: SCREEN, field: 'weight' }).catch((e: unknown) => e)
      expect(deviceRule(error)).toBe(rule)
      expect(deviceOptions(error)).toEqual([])
    }
    expect(deviceRule(await readDevice(client, fake.appId, { screen: SCREEN, field: 'name' }).catch((e: unknown) => e))).toBe('device_field_required')
    expect(deviceRule(await readDeviceLocation(client).catch((e: unknown) => e))).toBe('devices_unavailable')
  })

  it('listens to states and values; the stream error is thrown; aborting releases the device', async () => {
    const { fake, client } = engine()
    fake.devices.define(SCREEN, 'temp', { answer: READING })
    const seen: DeviceEvent[] = []
    const run = (async () => {
      for await (const e of listenDevice(client, fake.appId, { screen: SCREEN, field: 'temp' })) seen.push(e)
    })()
    const failed = run.catch((e: unknown) => e)
    await expect.poll(() => fake.devices.listening(SCREEN, 'temp')).toBe(true)
    fake.devices.emit(SCREEN, 'temp', 'state', { state: 'connecting', device: null })
    fake.devices.emit(SCREEN, 'temp', 'reading', { value: '1', display: '1' })
    fake.devices.emit(SCREEN, 'temp', 'error', { rule: 'device_disconnected', message: 'Gone.' })
    expect(deviceRule(await failed)).toBe('device_disconnected')
    expect(seen.map((e) => (e.kind === 'state' ? e.state.state : e.reading.value))).toEqual(['connecting', '1'])

    const controller = new AbortController()
    const second = (async () => {
      for await (const _ of listenDevice(client, fake.appId, { screen: SCREEN, field: 'temp' }, controller.signal)) void _
    })()
    const stopped = second.catch((e: unknown) => e)
    await expect.poll(() => fake.devices.listening(SCREEN, 'temp')).toBe(true)
    controller.abort()
    expect(await stopped).toMatchObject({ name: 'AbortError' })
    expect(fake.devices.listening(SCREEN, 'temp')).toBe(false)
  })

  it('the machine location and the capability', async () => {
    const { fake, client } = engine()
    const here = { value: '19.43,-99.13,12,2026-11-28T10:00:00Z', at: '2026-11-28T10:00:00Z' }
    fake.devices.location = here
    expect(await readDeviceLocation(client)).toEqual(here)
    expect(hasDevices(await client.getEngine())).toBe(true)
    expect(hasDevices({ capabilities: ['records'] })).toBe(false)
  })
})
