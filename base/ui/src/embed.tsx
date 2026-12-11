import { createRoot } from 'react-dom/client'
import { chosenIds, embedClient, type EmbedHandle, type EmbedHost, type EmbedState } from './embed/host'
import { EmbedApp } from './embed/EmbedApp'
import { buildCatalogWithProblems, languagesOf } from './i18n/catalog'
import { makeValue } from './i18n/I18n'
import { pickLanguage } from './i18n/localize'
import './styles.css'

// The embedded entry: the page's second build (`vite.embed.config.ts`), a single module and a single stylesheet
// for a phone's isolated web view. Like `main.tsx`, it declares no components.

export { EMBED_VERSION } from './embed/host'
export type { EmbedHandle, EmbedHost, EmbedRequest, EmbedResponse } from './embed/host'

/** Mounts in `container` the screen, report or panel that `host` asks for. */
export function mount(container: HTMLElement, host: EmbedHost): EmbedHandle {
  const { catalog, problems } = buildCatalogWithProblems()
  const language = pickLanguage([host.language, host.app.language], languagesOf(catalog), host.app.language)
  const { t } = makeValue(catalog, language, host.app.language)
  const client = embedClient(host, language, t('embed.no_uploads'))
  const resync: { current: (() => void) | null } = { current: null }
  const root = createRoot(container)
  let mounted = true
  let last = ''
  const tell = (state: EmbedState) => {
    const now = JSON.stringify(state)
    if (!mounted || now === last) return
    last = now
    host.onState?.(state)
  }
  const render = (ids: readonly number[] = []) =>
    root.render(<EmbedApp client={client} host={host} ids={chosenIds(ids)} total={new Set(ids).size} language={language} catalog={catalog} problems={problems} resync={resync} tell={tell} />)
  render(host.ids)
  return {
    refresh: () => resync.current?.(),
    setIds: (ids) => {
      if (mounted) render(ids)
    },
    unmount: () => {
      if (!mounted) return
      mounted = false
      root.unmount()
    },
  }
}
