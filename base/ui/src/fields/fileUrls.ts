import { useEffect, useState } from 'react'
import { FileUrls, type EngineClient } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'

const caches = new WeakMap<EngineClient, Map<string, FileUrls>>()

/** The object URLs of an app's files, shared by everything that shows them. */
export function fileUrls(client: EngineClient, app: string): FileUrls {
  let apps = caches.get(client)
  if (!apps) caches.set(client, (apps = new Map()))
  let urls = apps.get(app)
  if (!urls) apps.set(app, (urls = new FileUrls(client, app)))
  return urls
}

export interface FileUrl {
  url: string | null
  error: string | null
}

const NOTHING: FileUrl = { url: null, error: null }
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** The URL of a file's thumbnail or content while it is in use; `null`: none. */
export function useFileUrl(file: string | null, what: 'thumbnail' | 'content'): FileUrl {
  const { client, appId } = useEngine()
  const [state, setState] = useState<FileUrl>(NOTHING)
  useEffect(() => {
    setState(NOTHING)
    if (file === null) return
    let mine = true
    const { url, release } = fileUrls(client, appId).acquire(file, what)
    url.then(
      (u) => mine && setState({ url: u, error: null }),
      (e) => mine && setState({ url: null, error: messageOf(e) }),
    )
    return () => {
      mine = false
      release()
    }
  }, [client, appId, file, what])
  return state
}

/** The URL of a file that is still in the page. */
export function useBlobUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) return setUrl(null)
    const made = URL.createObjectURL(blob)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [blob])
  return url
}

/** Saves a copy of the file, as a browser download. */
export async function saveCopy(client: EngineClient, app: string, file: { id: string; name: string }): Promise<void> {
  const { url, release } = fileUrls(client, app).acquire(file.id)
  try {
    const link = document.createElement('a')
    link.href = await url
    // Without the marks that turn text around: with them a program reads as a document.
    link.download = file.name.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    link.click()
  } finally {
    // The download reads the URL after the click: it is released after a minute.
    setTimeout(release, 60_000)
  }
}
