import { useMemo } from 'react'
import type { EngineClient } from '../../sdk'
import { AiPersonProvider } from './ai-person/AiPerson'
import { EngineProvider, useEngine } from './engine/EngineContext'
import { buildCatalogWithProblems, languagesOf } from './i18n/catalog'
import { I18nProvider } from './i18n/I18n'
import { pickLanguage } from './i18n/localize'
import { LiveProvider } from './live/Live'
import { Shell } from './shell/Shell'

interface Props {
  client: EngineClient
  appId: string
  /** Languages the person prefers, in order (the window's first, then the browser's). */
  preferredLanguages?: string[]
}

export function App(props: Props) {
  return (
    <EngineProvider client={props.client} appId={props.appId}>
      <Localized preferred={props.preferredLanguages ?? []} />
    </EngineProvider>
  )
}

function Localized({ preferred }: { preferred: string[] }) {
  const { app } = useEngine()
  const { catalog, problems } = useMemo(() => buildCatalogWithProblems(), [])
  const appLanguage = app?.language ?? 'en'
  const language = pickLanguage([...preferred, appLanguage], languagesOf(catalog), appLanguage)
  return (
    <I18nProvider language={language} appLanguage={appLanguage} catalog={catalog} problems={problems}>
      <AiPersonProvider>
        <LiveProvider>
          <Shell />
        </LiveProvider>
      </AiPersonProvider>
    </I18nProvider>
  )
}
