import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { components } from './schema'
import type { AuditEntry, Me, SharingState } from './types'

// An app made with the template opens as a remote app through the engine, over the local network or the internet.
// The template does not talk to the host: its page uses the door of its own engine. What changes for it is the
// contract it copies: the invitation may arrive without addresses and a saved connection may have no fingerprint.
// These tests pin that copy (`base/schemas`, `base/sdk/schema.d.ts`).

const here = dirname(fileURLToPath(import.meta.url))
const schemas = join(here, '..', 'schemas')
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))

const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true })
addFormats(ajv)
for (const file of readdirSync(schemas).filter((f) => f.endsWith('.schema.json'))) ajv.addSchema(read(join(schemas, file)))
const invitation = ajv.getSchema('https://villapps.com/contract/v1/schemas/invitation.schema.json')!

// The same data as the engine contract examples (`contract/v1/examples/invitation/`).
const common = {
  v: 1,
  host: { name: 'dueña@example.com' },
  app: { id: 'project_plan', title: 'Project plan' },
  account: '48213',
  key: 'Zk3sY8pQ2wN6rT0vB4xM7cH1jL5gF9dA2eK6uI0oP3q',
  expires_at: '2026-11-30T18:00:00Z',
}
const lan = {
  addresses: ['192.168.1.20', '10.0.0.7'],
  port: 54680,
  fingerprint: '3f9a1c0be27d4e58a6b2c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4',
}
const internetKey = '5c1e8f0a2b3d4e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7'

describe('remote app · the invitation, with or without addresses', () => {
  it('accepts the invitation of an app shared on the local network (addresses, port and fingerprint)', () => {
    expect(invitation({ ...common, installation_key: internetKey, ...lan }), JSON.stringify(invitation.errors)).toBe(true)
  })

  it('accepts the invitation of an app shared over the internet only: no addresses, port or fingerprint', () => {
    expect(invitation({ ...common, installation_key: internetKey }), JSON.stringify(invitation.errors)).toBe(true)
  })

  it('rejects an invitation with only part of the local network data: all three go together or none', () => {
    for (const missing of ['addresses', 'port', 'fingerprint'] as const) {
      const partial: Record<string, unknown> = { ...common, installation_key: internetKey, ...lan }
      delete partial[missing]
      expect(invitation(partial), `sin ${missing}`).toBe(false)
      expect(invitation.errors?.some((e) => e.keyword === 'dependentRequired'), `sin ${missing}`).toBe(true)
    }
  })

  it('still does not admit fields the format does not have (a single format, no additions)', () => {
    expect(invitation({ ...common, installation_key: internetKey, transport: 'tunnel' })).toBe(false)
  })
})

describe('remote app · the SDK types', () => {
  it('a saved connection to a host reachable only over the internet has no addresses, port or fingerprint', () => {
    type Remote = components['schemas']['Remote']
    const remote: Remote = {
      id: 1,
      host_name: 'dueña@example.com',
      app: { id: 'project_plan', title: 'Project plan' },
      addresses: null,
      port: null,
      fingerprint: null,
      origin: 'http://127.0.0.1:41235',
      state: 'ready',
      added_at: '2026-11-25T18:00:00Z',
      transport: 'tunnel',
    }
    expect(remote.transport).toBe('tunnel')
    expectTypeOf<Remote['addresses']>().toEqualTypeOf<string[] | null>()
    expectTypeOf<Remote['fingerprint']>().toEqualTypeOf<string | null>()
    expectTypeOf<NonNullable<Remote['transport']>>().toEqualTypeOf<'lan' | 'tunnel'>()
  })

  it('sharing carries, besides the local network, its internet part', () => {
    type Internet = NonNullable<SharingState['internet']>
    expectTypeOf<Internet['on']>().toEqualTypeOf<boolean>()
    expectTypeOf<Internet['requested']>().toEqualTypeOf<boolean>()
    expectTypeOf<Internet['reasons'][number]['rule']>().toEqualTypeOf<
      | 'sharing_needs_account'
      | 'sharing_needs_page'
      | 'service_unreachable'
      | 'internet_needs_subscription'
      | 'internet_needs_service_update'
      | 'internet_transport_failed'
      | 'internet_machine_unknown'
    >()
  })

  it('whoever uses the page and the audit log know the route of a mobile phone and the internet actions', () => {
    expectTypeOf<'companion'>().toMatchTypeOf<Me['via']>()
    expectTypeOf<'companion'>().toMatchTypeOf<AuditEntry['actor']['via']>()
    expectTypeOf<'internet_proposed' | 'internet_proposal_rejected' | 'internet_on' | 'internet_off'>().toMatchTypeOf<
      AuditEntry['action']
    >()
  })
})
