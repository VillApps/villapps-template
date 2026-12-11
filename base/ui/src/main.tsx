import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { EngineClient, readWindowSession } from '../../sdk'
import { App } from './App'
import { buildCatalog, languagesOf } from './i18n/catalog'
import { I18nProvider } from './i18n/I18n'
import { NoSession } from './NoSession'
import { pickLanguage } from './i18n/localize'
import { followTheme } from './theme'
import './fonts.css'
import './styles.css'

// This file declares no components: if it declared one, the development server would take it for a Fast Refresh
// boundary, would run it again on a hot change and would create a second React root on the same page.

const root = createRoot(document.getElementById('root')!)
const catalog = buildCatalog()
const session = readWindowSession()
// The session's theme is applied before painting and with every renewed session, without reloading what the person is typing.
followTheme(session)
const preferred = [session?.language, ...(navigator.languages ?? [navigator.language])].filter((l): l is string => !!l)
const language = pickLanguage(preferred, languagesOf(catalog), 'en')

if (!session) {
  // Without an engine session there is nothing to read: this page only works inside the window the engine opens.
  root.render(
    <I18nProvider language={language} appLanguage="en" catalog={catalog}>
      <NoSession />
    </I18nProvider>,
  )
} else {
  // The session only lives in this memory: it is not written to disk, to browser storage or to cookies.
  const client = new EngineClient({ door: session.door, token: session.token, language })
  // If the window renews the session (`villapps:session`), the requests and the change stream continue with the new one, without reloading.
  client.followSession({ app: session.app })
  root.render(
    <StrictMode>
      <App client={client} appId={session.app} preferredLanguages={preferred} />
    </StrictMode>,
  )
}
