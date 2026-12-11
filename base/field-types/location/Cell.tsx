import { locationText, parseLocation } from '../../sdk'
import type { FieldCellProps } from '../../ui/src/field-types'

export default function LocationCell({ value }: FieldCellProps) {
  const text = typeof value === 'string' ? value : ''
  const place = parseLocation(text)
  return (
    <span className="cell-code" dir="ltr">
      {place ? locationText(place) : text}
    </span>
  )
}
