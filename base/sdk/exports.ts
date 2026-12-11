import type { EngineClient } from './client'
import { EngineError } from './errors'
import type { DetailOf, Near } from './pieces'
import type { components } from './schema'

type S = components['schemas']

// Export (CSV and XLSX, written by the engine) and print or save as PDF (done by the window). The page only asks: the
// engine and the window ask every time whether this person has `action:<screen>.export`.

export type ExportFormat = 'csv' | 'xlsx'
/** What this page can get out of a screen (`getScreenExport`). */
export type ScreenExport = S['ScreenExport']
/** The language of the file's headers: the engine's six. */
export const EXPORT_LANGUAGES = ['es', 'en', 'zh-CN', 'ru', 'hi', 'ar'] as const
export type ExportLanguage = (typeof EXPORT_LANGUAGES)[number]
/** The engine language that corresponds to the page's, if it has one. */
export function exportLanguage(language: string): ExportLanguage | undefined {
  return EXPORT_LANGUAGES.find((l) => l === language) ?? EXPORT_LANGUAGES.find((l) => l.split('-')[0] === language.split('-')[0])
}
/** The body of exporting a list: format, columns and the same search, filter and order that is being viewed. */
export interface ListExport {
  format: ExportFormat
  columns?: string[]
  search?: string
  filter?: unknown[]
  order?: string
  /** The list's proximity: exports the same records, in that order (there is no distance column). */
  near?: Near
  /** The detail panel from which it is exported. */
  detail?: DetailOf
  /** The day of whoever asks (`YYYY-MM-DD`), for what depends on validity. */
  today?: string
  language?: ExportLanguage
}
/** The body of exporting a query from a custom-view screen that names it in its `exports`. */
export interface QueryExport {
  format: ExportFormat
  screen: string
  params?: S['QueryParams']
  language?: ExportLanguage
}

/** The file the engine answered. */
export interface ExportFile {
  blob: Blob
  name: string
  /** Data rows, without the header. */
  rows: number
}

/** How the window answers a request (`window.__VILLAPPS_WINDOW__`). */
export interface WindowAnswer {
  id: number
  verb: string
  result: 'done' | 'denied' | 'cancelled' | 'busy' | 'error'
  file?: string
  rows?: number
  rule?: string
  message?: string
}
export interface WindowPrintOptions {
  orientation?: 'portrait' | 'landscape'
}
/** What an app's window offers its page. Outside a window it does not exist. */
export interface VillappsWindow {
  print(screen: string, options?: WindowPrintOptions): Promise<WindowAnswer>
  pdf(screen: string, options?: WindowPrintOptions): Promise<WindowAnswer>
  export(screen: string, body: ListExport | QueryExport, options?: { query?: string }): Promise<WindowAnswer>
}

declare global {
  // eslint-disable-next-line no-var
  var __VILLAPPS_WINDOW__: VillappsWindow | undefined
  interface Window {
    __VILLAPPS_WINDOW__?: VillappsWindow
  }
}

/** The app window where this page runs, or `null` if it is another browser (the development one). */
export function appWindow(scope: { __VILLAPPS_WINDOW__?: VillappsWindow } = globalThis): VillappsWindow | null {
  return scope.__VILLAPPS_WINDOW__ ?? null
}

/** How it ended: the file and its rows (if known), or that the person closed the dialog without saving. */
export interface ExportOutcome {
  result: 'done' | 'cancelled'
  file: string | null
  rows: number | null
}

/**
 * What did not come out and why: `rule` is the engine's (`export_too_large`, `export_busy`, `denied`…) or the window's
 * (`background`, `pdf_failed`, `no_answer`…). `engine` carries the engine's error when the page received it whole.
 */
export class ExportError extends Error {
  readonly rule: string
  readonly engine: EngineError | null
  constructor(rule: string, message: string, engine: EngineError | null = null) {
    super(message)
    this.name = 'ExportError'
    this.rule = rule
    this.engine = engine
  }
}

/** The error with its rule, whether it comes from the engine or elsewhere. */
export function toExportError(error: unknown): ExportError {
  if (error instanceof ExportError) return error
  if (error instanceof EngineError) return new ExportError(error.details.find((d) => d.rule)?.rule ?? error.code, error.message, error)
  return new ExportError('unknown', error instanceof Error ? error.message : String(error))
}

/** What the window answered, as a result or as a named error. */
export function outcomeOf(answer: WindowAnswer): ExportOutcome {
  if (answer.result === 'done') return { result: 'done', file: answer.file ?? null, rows: answer.rows ?? null }
  if (answer.result === 'cancelled') return { result: 'cancelled', file: null, rows: null }
  const rule = answer.rule ?? (answer.result === 'denied' ? 'denied' : answer.result === 'busy' ? 'window_busy' : 'unknown')
  throw new ExportError(rule, answer.message ?? '')
}

/** Delivers a file built on the page (only where the page can download). */
export function saveBlob(blob: Blob, name: string, doc: Document = document): void {
  const url = URL.createObjectURL(blob)
  const a = doc.createElement('a')
  a.href = url
  a.download = name
  a.hidden = true
  doc.body.append(a)
  a.click()
  a.remove()
  // The download already took the file: it is released after the browser started it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** The file name from a `Content-Disposition` (`filename*` in UTF-8 before `filename`). */
export function fileNameOf(disposition: string | null): string | null {
  if (!disposition) return null
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)
  if (star) {
    try {
      return decodeURIComponent(star[1]!.trim())
    } catch {
      // Badly encoded: the other one is used.
    }
  }
  const plain = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition)
  return plain ? (plain[1]?.replace(/\\(.)/g, '$1') ?? plain[2]!.trim()) : null
}

export interface ExportsApi {
  /** What this page can get out of the screen right now. */
  screen(screen: string): Promise<ScreenExport>
  list(screen: string, body: ListExport): Promise<ExportOutcome>
  query(query: string, body: QueryExport): Promise<ExportOutcome>
}

export interface ExportsOptions {
  /** The window that saves the files (by default this page's); `null` to request them with `fetch`. */
  window?: VillappsWindow | null
  /** How to deliver the file without a window (by default, a browser download). */
  save?: (blob: Blob, name: string) => void
}

/** The export operations bound to an app: through the window if there is one; otherwise, with `fetch` and a download. */
export function exportsApi(client: EngineClient, app: string, options: ExportsOptions = {}): ExportsApi {
  const win = options.window === undefined ? appWindow() : options.window
  const save = options.save ?? saveBlob
  const deliver = (file: ExportFile): ExportOutcome => {
    save(file.blob, file.name)
    return { result: 'done', file: file.name, rows: file.rows }
  }
  return {
    screen: (screen) => client.getScreenExport(app, screen),
    async list(screen, body) {
      try {
        return win ? outcomeOf(await win.export(screen, body)) : deliver(await client.exportList(app, screen, body))
      } catch (error) {
        throw toExportError(error)
      }
    },
    async query(query, body) {
      try {
        return win ? outcomeOf(await win.export(body.screen, body, { query })) : deliver(await client.exportQuery(app, query, body))
      } catch (error) {
        throw toExportError(error)
      }
    },
  }
}
