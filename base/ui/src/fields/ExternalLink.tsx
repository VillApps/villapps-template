import type { ReactNode } from 'react'
import type { ParsedLink } from '../../../sdk'

/** A link that opens outside the window: only already-checked `https`, without giving the other page this window or where it came from. */
export function ExternalLink({ link, children, className, label }: { link: ParsedLink; children: ReactNode; className?: string; label?: string }) {
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={className} aria-label={label} title={link.value} onClick={(e) => e.stopPropagation()}>
      {children}
    </a>
  )
}
