export interface MeasureFinding {
  /** The path as given. */
  file: string
  /** 1-based line of the value. */
  line: number
  /** As written: `padding-inline` in CSS, `paddingInline` in a view. */
  property: string
  /** The loose value as written, e.g. `12px` or `8`. */
  value: string
  /** The nearest base name, e.g. `var(--space-4)`, or `null` when none is near. */
  suggestion: string | null
}
export const MEASURE_NAMES: Record<'space' | 'text' | 'height' | 'radius' | 'row', Record<string, number>>
export function cssMeasureFindings(text: string, file: string): MeasureFinding[]
export function viewMeasureFindings(text: string, file: string): MeasureFinding[]
export function describeMeasureFinding(finding: MeasureFinding, language?: string): string
