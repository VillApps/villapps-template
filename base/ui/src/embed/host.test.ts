import { describe, expect, it, vi } from 'vitest'
import { EngineError, putUploadPart, readFile, readFileThumbnail, type AppInfo, type EngineInfo } from '../../../sdk'
import { chosenIds, embedClient, embedEngine, embedFetch, EMBED_CAPABILITIES, type EmbedRequest, type EmbedResponse } from './host'

const app = { id: 'my_app', title: 'My app', status: 'approved', api_version: '1.0', language: 'en' } as unknown as AppInfo
const engine = { api: { major: 1, minor: 0, supported_majors: [1] }, engine: { version: 'x' }, capabilities: ['records', 'exports', 'changes'], field_types: [], limits: {}, test_mode: true } as unknown as EngineInfo

function setup(answer: (request: EmbedRequest) => EmbedResponse | Promise<EmbedResponse>) {
  const sent: EmbedRequest[] = []
  const host = { app, engine, send: async (request: EmbedRequest) => (sent.push(request), answer(request)) }
  return { sent, fetch: embedFetch(host, 'no uploads'), client: embedClient(host, 'es', 'no uploads') }
}
const ok = (body: unknown = {}): EmbedResponse => ({ status: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

describe('the hosted page · fetch over the bridge', () => {
  it('answers the engine and the app here, sending nothing, and does not send the session or the via', async () => {
    const { sent, client, fetch } = setup(() => ok({ atoms: [] }))
    expect((await client.getEngine()).capabilities).toEqual(['records'])
    expect(await client.listApps()).toEqual([app])
    expect(sent).toEqual([])
    await client.listAtoms('my_app', 'screen')
    expect(sent).toEqual([{ method: 'GET', path: '/v1/apps/my_app/atoms?kind=screen', headers: { 'Accept-Language': 'es' }, body: null, binary: false }])
    await fetch('http://x/v1/apps/my_app/status', { headers: new Headers({ AUTHORIZATION: 'Bearer x', 'villapps-VIA': 'person', 'X-Other': '1' }) })
    expect(sent[1]!.headers).toEqual({ 'x-other': '1' })
  })

  it('sends the body as text and delivers the engine error in its shape', async () => {
    const { sent, client } = setup(() => ({ status: 403, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: { code: 'permission_denied', message: 'no', details: [{ rule: 'denied', message: 'no' }] } }) }))
    await expect(client.runQuery('my_app', 'app.q', { a: 1 })).rejects.toMatchObject({ status: 403, code: 'permission_denied', details: [{ rule: 'denied' }] })
    expect(sent[0]).toMatchObject({ method: 'POST', path: '/v1/apps/my_app/queries/app.q/run', body: '{"params":{"a":1}}', headers: { 'Content-Type': 'application/json' } })
  })

  it('requests a file and its thumbnail as bytes, and returns them whole', async () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i)
    const body = btoa(String.fromCharCode(...bytes))
    const { sent, client } = setup((r) => ({ status: r.headers.Range ? 206 : 200, headers: { 'Content-Type': 'image/png', 'Content-Range': 'bytes 0-255/900' }, body, binary: true }))
    const part = await readFile(client, 'my_app', 'f/1', { range: { from: 0, to: 255 } })
    expect([...part.bytes]).toEqual([...bytes])
    expect(part).toMatchObject({ type: 'image/png', total: 900, partial: true })
    expect((await readFileThumbnail(client, 'my_app', 'f1')).size).toBe(256)
    expect(sent.map((r) => [r.path, r.binary])).toEqual([
      ['/v1/apps/my_app/files/f%2F1', true],
      ['/v1/apps/my_app/files/f1/thumbnail', true],
    ])
  })

  it('a 304 carries no body, even if it comes with text', async () => {
    const { client, fetch } = setup(() => ({ status: 304, headers: {}, body: 'x' }))
    expect(await client.readSnapshot('my_app', [{ id: 'app.q' }], { etag: 'e' })).toBeNull()
    expect((await fetch('http://x/v1/apps/my_app/read')).body).toBeNull()
  })

  it('on abort it is rejected right away, whether or not the host answers', async () => {
    const { fetch, sent } = setup(() => new Promise<EmbedResponse>(() => {}))
    const controller = new AbortController()
    const pending = fetch('http://x/v1/apps/my_app/read', { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await expect(fetch('http://x/v1/apps/my_app/read', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(sent).toHaveLength(1)
  })

  it('no connection is a `TypeError`, which the client turns into `unreachable`; an impossible response, too', async () => {
    const { client, fetch } = setup(() => Promise.reject(new Error('offline')))
    await expect(fetch('http://x/v1/apps/my_app/status')).rejects.toBeInstanceOf(TypeError)
    await expect(client.getStatus('my_app')).rejects.toMatchObject({ status: 0, code: 'unreachable' })
    await expect(setup(() => ({ status: 0, headers: {}, body: '' })).client.getStatus('my_app')).rejects.toMatchObject({ code: 'unreachable' })
  })

  it('sending bytes is refused here, in the contract shape', async () => {
    const { client, sent } = setup(() => ok())
    const refused = { status: 501, message: 'no uploads', details: [{ rule: 'embed_no_uploads' }] }
    const error = await putUploadPart(client, 'my_app', 'u', 1, new Uint8Array([1])).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(EngineError)
    expect(error).toMatchObject(refused)
    await expect(client.uploadLoadFile('my_app', 'app.l', new Blob(['x']), 'x.csv')).rejects.toMatchObject(refused)
    expect(sent).toEqual([])
  })
})

describe('the hosted page · what it sees and the chosen ones', () => {
  it('only the allowed capabilities remain', () => {
    const refused = ['exports', 'loads', 'sources', 'devices', 'panels', 'live-capture', 'notices', 'map', 'changes', 'audit', 'undo', 'production', 'ai-with-person', 'ai-steps', 'entries', 'license', 'page', 'never-heard-of']
    const full = { ...engine, capabilities: [...refused, ...EMBED_CAPABILITIES] }
    expect(embedEngine(full).capabilities).toEqual([...EMBED_CAPABILITIES])
    expect(embedEngine({ ...engine, capabilities: refused }).capabilities).toEqual([])
    expect(full.capabilities).toHaveLength(refused.length + EMBED_CAPABILITIES.length)
  })

  it('the chosen ones go without repeats and up to a hundred', () => {
    expect(chosenIds()).toEqual([])
    expect(chosenIds([3, 1, 3])).toEqual([3, 1])
    expect(chosenIds(Array.from({ length: 150 }, (_, i) => i + 1))).toHaveLength(100)
  })

  it('touches nothing that an opaque origin denies', async () => {
    const touched = vi.fn()
    for (const name of ['localStorage', 'sessionStorage'] as const) vi.spyOn(window, name, 'get').mockImplementation(() => (touched(), undefined as never))
    vi.spyOn(document, 'cookie', 'get').mockImplementation(() => (touched(), ''))
    await import('../embed')
    expect(touched).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})
