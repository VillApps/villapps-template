import { useEffect, useMemo, useState } from 'react'
import {
  appWindow,
  EngineError,
  exportLanguage,
  exportsApi,
  ExportError,
  outcomeOf,
  saveBlob,
  toExportError,
  type ExportFormat,
  type ExportOutcome,
  type ListExport,
  type QueryParams,
  type VillappsWindow,
  type WindowPrintOptions,
} from '../../../sdk'
import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { useI18n } from '../i18n/I18n'
import { chartPng, fileStem } from './png'
import { useScreenId } from './ScreenContext'

/** What a screen can export from the app and how to ask for it. Each request is rejected with `ExportError` (its `rule` and its message). */
export interface UseExport {
  /** Whether it can be done is already known. */
  ready: boolean
  /** This page has `action:<screen>.export`. The engine and the window check it again on each request. */
  allowed: boolean
  formats: ExportFormat[]
  /** The queries this page can export from the screen (custom view). */
  canExportQuery: (query: string) => boolean
  /** Print and PDF are done by the app's window: in another browser they are not offered. */
  canPrint: boolean
  /** Images can be saved: not in another person's app window, which does not save downloads from the page. */
  canSaveImages: boolean
  /** Reading the permission failed (not having it is not a failure). */
  error: EngineError | null
  exportList: (body: ListExport) => Promise<ExportOutcome>
  exportQuery: (query: string, options: { format: ExportFormat; params?: QueryParams }) => Promise<ExportOutcome>
  print: (options?: WindowPrintOptions) => Promise<ExportOutcome>
  pdf: (options?: WindowPrintOptions) => Promise<ExportOutcome>
  /** A chart's image (its SVG), with its title. */
  saveImage: (svg: SVGSVGElement, title: string) => Promise<ExportOutcome>
}

type Right = { allowed: boolean; formats: ExportFormat[]; queries: string[] }
const NONE: Right = { allowed: false, formats: [], queries: [] }

/** Export from a screen; without naming one, from the custom view where it is used. */
export function useExport(screenId?: string | null): UseExport {
  const here = useScreenId()
  const screen = screenId === undefined ? here : screenId
  const { client, appId, info, atoms, grants } = useEngine()
  const index = useAtomIndex()
  const { language } = useI18n()
  const win: VillappsWindow | null = appWindow()
  const supported = info?.capabilities.includes('exports') ?? false
  const custom = screen !== null && screenOf(index.screens.get(screen))?.view === 'custom'
  const [read, setRead] = useState<Right | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [local, setLocal] = useState<boolean | null>(null)

  // A list knows its permission from the atoms; a custom view also asks which queries it can export. It asks
  // again when the atoms or the permissions change.
  useEffect(() => {
    if (!supported || !custom || screen === null) return
    let cancelled = false
    client
      .getScreenExport(appId, screen)
      .then((right) => {
        if (cancelled) return
        setRead({ allowed: right.allowed, formats: right.formats, queries: right.queries })
        setError(null)
      })
      .catch((e) => {
        if (cancelled) return
        setRead(NONE)
        setError(e instanceof EngineError && e.code !== 'permission_denied' && e.status !== 404 ? e : null)
      })
    return () => {
      cancelled = true
    }
  }, [client, appId, screen, custom, supported, atoms, grants])

  // In a window, if the app belongs to another person the page does not save downloads.
  const inWindow = win !== null
  useEffect(() => {
    if (!inWindow) return
    let cancelled = false
    client
      .me(appId)
      .then((me) => !cancelled && setLocal(me.door === 'local'))
      .catch(() => !cancelled && setLocal(false))
    return () => {
      cancelled = true
    }
  }, [client, appId, inWindow])

  return useMemo<UseExport>(() => {
    const right: Right = !supported || screen === null ? NONE : custom ? (read ?? NONE) : { allowed: grants.isGranted(screen) && !grants.isActionDenied(screen, 'export'), formats: ['csv', 'xlsx'], queries: [] }
    const spoken = exportLanguage(language)
    const inLanguage = spoken ? { language: spoken } : {}
    const api = exportsApi(client, appId, { window: win })
    const own = (): string => {
      if (screen === null) throw new ExportError('no_screen', 'There is no screen to export from.')
      return screen
    }
    const canonical = (query: string) => atoms.find((a) => a.kind === 'query' && (a.id === query || (a.definition as { aliases?: string[] } | null)?.aliases?.includes(query)))?.id ?? query
    const paper = async (verb: 'print' | 'pdf', options?: WindowPrintOptions) => {
      if (!win) throw new ExportError('no_window', '')
      return outcomeOf(await win[verb](own(), options))
    }
    return {
      ready: screen === null || (info !== null && (!supported || !custom || read !== null)),
      allowed: right.allowed,
      formats: right.formats,
      canExportQuery: (query) => right.allowed && right.formats.length > 0 && right.queries.includes(canonical(query)),
      canPrint: win !== null,
      canSaveImages: win === null || local === true,
      error,
      exportList: async (body) => api.list(own(), { ...inLanguage, ...body }),
      exportQuery: async (query, { format, params }) => api.query(canonical(query), { format, screen: own(), ...(params && Object.keys(params).length > 0 ? { params } : {}), ...inLanguage }),
      print: (options) => paper('print', options),
      pdf: (options) => paper('pdf', options),
      saveImage: async (svg, title) => {
        if (win && !local) throw new ExportError('images_remote', '')
        const name = `${fileStem(title)}.png`
        try {
          saveBlob(await chartPng(svg, title), name)
        } catch (e) {
          throw new ExportError('image_failed', toExportError(e).message)
        }
        return { result: 'done', file: name, rows: null }
      },
    }
  }, [client, appId, screen, custom, supported, info, read, error, local, atoms, grants, language, win])
}
