import { parseLink } from '../../sdk'
import type { FieldCellProps } from '../../ui/src/field-types'
import { ExternalLink } from '../../ui/src/fields/ExternalLink'

/** The link's domain, which opens the link; a value that is not a link is shown as text. */
export default function LinkCell({ value }: FieldCellProps) {
  const text = typeof value === 'string' ? value : ''
  const link = parseLink(text)
  if (!link) return <bdi>{text}</bdi>
  return (
    <ExternalLink link={link}>
      <bdi>{link.domain}</bdi>
    </ExternalLink>
  )
}
