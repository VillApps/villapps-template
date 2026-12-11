/** A file size as it reads. */
export function sizeText(bytes: number, language: string): string {
  const units = ['byte', 'kilobyte', 'megabyte'] as const
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i += 1
  }
  return new Intl.NumberFormat(language, { style: 'unit', unit: units[i], maximumFractionDigits: i === 0 ? 0 : 1 }).format(value)
}

/** A converted value, as a record carries it. */
export function valueText(value: unknown, yes: string, no: string): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? yes : no
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}
