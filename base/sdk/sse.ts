/** An event of the `text/event-stream` stream: `event`, `id` and the JSON of `data`. */
export interface ServerEvent {
  event: string
  id: string | null
  data: unknown
}

/**
 * Reads a server-sent event stream with `fetch` (the session travels in the header, never in the address). It joins
 * the `data:` lines of each event, ignores comments (`:`) and delivers an event on seeing the blank line.
 */
export async function* readEventStream(body: ReadableStream<Uint8Array>): AsyncGenerator<ServerEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let event = 'message'
  let id: string | null = null
  let data: string[] = []

  const flush = (): ServerEvent | null => {
    if (data.length === 0 && event === 'message' && id === null) return null
    const raw = data.join('\n')
    let parsed: unknown = raw
    try {
      parsed = raw === '' ? null : JSON.parse(raw)
    } catch {
      parsed = raw
    }
    const out = { event, id, data: parsed }
    event = 'message'
    id = null
    data = []
    return out
  }

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const match = /\r\n|\n|\r/.exec(buffer)
        if (!match) break
        // A trailing \r may be half of a \r\n: it waits for the next chunk.
        if (match[0] === '\r' && match.index === buffer.length - 1) break
        const line = buffer.slice(0, match.index)
        buffer = buffer.slice(match.index + match[0].length)
        if (line === '') {
          const ready = flush()
          if (ready) yield ready
        } else if (!line.startsWith(':')) {
          const colon = line.indexOf(':')
          const field = colon === -1 ? line : line.slice(0, colon)
          const text = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')
          if (field === 'event') event = text
          else if (field === 'id') id = text
          else if (field === 'data') data.push(text)
        }
      }
    }
  } finally {
    // However it is left (also when the reader fails), the stream is closed: otherwise the connection stays open.
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
