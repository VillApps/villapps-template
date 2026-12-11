import { useEffect, useRef } from 'react'

/** Reports, once, that what sits next to it has already been painted: inside a `Suspense` it is not mounted while its sibling loads or if it fails. */
export function Committed({ onCommit }: { onCommit: () => void }) {
  const latest = useRef(onCommit)
  latest.current = onCommit
  useEffect(() => latest.current(), [])
  return null
}
