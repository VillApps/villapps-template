import type { ListExport } from '../../../sdk'
import { useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import type { PieceContext, PieceStatus, ReportActionContext } from '../reports/types'
import { ExportMenu, type ExportChoice } from './ExportMenu'
import { useExport, type UseExport } from './useExport'

/** Export a list: everything visible with the current search, filters and order, across all its pages. */
export function ListExportMenu({ screenId, body }: { screenId: string; body: Omit<ListExport, 'format'> }) {
  const t = useT()
  const exp = useExport(screenId)
  if (!exp.allowed) return null
  const choices = exp.formats.map<ExportChoice>((format) => ({ key: format, label: t(`export.${format}`), run: () => exp.exportList({ format, ...body }) }))
  return <ExportMenu label={t('export.title')} choices={choices} />
}

/** A reserved piece, one with an error or one still loading has nothing to export. */
const hasData = (status: PieceStatus) => !['loading', 'withheld', 'error'].includes(status)

/** What comes out of a piece: its data (CSV and XLSX) and, if it is a drawn chart, its image. */
export function PieceExportMenu({ exp, piece }: { exp: UseExport; piece: PieceContext }) {
  const t = useT()
  if (!exp.allowed) return null
  const choices: ExportChoice[] = []
  if (exp.canExportQuery(piece.query) && hasData(piece.status)) {
    for (const format of exp.formats) choices.push({ key: format, label: t(`export.${format}`), run: () => exp.exportQuery(piece.query, { format, params: piece.params }) })
  }
  if (piece.kind === 'chart' && piece.status === 'ready' && exp.canSaveImages) {
    const svg = piece.svg
    if (piece.stale) choices.push({ key: 'png', label: t('export.png'), disabled: true, note: t('list.loading'), run: () => Promise.reject(new Error('stale')) })
    else choices.push(svg ? { key: 'png', label: t('export.png'), run: () => exp.saveImage(svg, piece.title) } : { key: 'png', label: t('export.png'), disabled: true, note: t('export.png.none'), run: () => Promise.reject(new Error('no svg')) })
  }
  return <ExportMenu small label={t('export.piece')} choices={choices} />
}

/** What comes out of the whole report: PDF, print and the indicators' data (which have no button of their own). */
export function ReportExportMenu({ exp, context, onPrint }: { exp: UseExport; context: ReportActionContext; onPrint?: () => void }) {
  const t = useT()
  if (exp.error) return <EngineErrorNotice error={exp.error} />
  if (!exp.allowed) return null
  const paper = (verb: 'pdf' | 'print'): ExportChoice => ({
    key: verb,
    label: t(`export.${verb}`),
    disabled: !exp.canPrint,
    note: exp.canPrint ? undefined : t('export.rule.no_window'),
    run: () => {
      onPrint?.()
      return exp[verb]()
    },
  })
  const choices = [paper('pdf'), paper('print')]
  // One row per indicator query: two that read the same thing give the same file.
  const seen = new Set<string>()
  for (const piece of context.pieces) {
    const key = `${piece.query} ${JSON.stringify(piece.params ?? {})}`
    if (piece.kind !== 'indicator' || !hasData(piece.status) || seen.has(key) || !exp.canExportQuery(piece.query)) continue
    seen.add(key)
    for (const format of exp.formats) choices.push({ key: `${key}.${format}`, label: t(`export.data.${format}`, { what: piece.title }), run: () => exp.exportQuery(piece.query, { format, params: piece.params }) })
  }
  return <ExportMenu label={t('export.title')} choices={choices} />
}
