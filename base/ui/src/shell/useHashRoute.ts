import { useCallback, useEffect, useState } from 'react'

const read = () => decodeURIComponent(globalThis.location?.hash.replace(/^#\/?/, '') ?? '')

/** The open screen lives in the address (`#/app.pendientes`): it can be returned to and nothing is saved to disk. */
export function useHashRoute(): [string, (screen: string) => void] {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const onChange = () => setRoute(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const navigate = useCallback((screen: string) => {
    window.location.hash = `/${encodeURIComponent(screen)}`
  }, [])
  return [route, navigate]
}
