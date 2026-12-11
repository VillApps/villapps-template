import { useT } from './i18n/I18n'

/** What shows without an engine session: this page only works inside the window the engine opens. */
export function NoSession() {
  const t = useT()
  return (
    <main className="no-session">
      <h1>{t('boot.no_session.title')}</h1>
      <p>{t('boot.no_session.body')}</p>
      <pre>npm run dev</pre>
    </main>
  )
}
