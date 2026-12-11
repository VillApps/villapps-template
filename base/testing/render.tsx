import { render } from '@testing-library/react'
import { App } from '../ui/src/App'
import type { FakeEngine } from './fake-engine'

/** Mounts the whole app against the fake engine, as the window would. */
export function renderApp(fake: FakeEngine, options: { language?: string } = {}) {
  window.location.hash = ''
  const language = options.language ?? 'en'
  return render(<App client={fake.client(language)} appId={fake.appId} preferredLanguages={[language]} />)
}
