import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { EngineProvider } from '../engine/EngineContext'
import { buildCatalogWithProblems } from '../i18n/catalog'
import { I18nProvider } from '../i18n/I18n'
import { Notices } from './Notices'

describe('notice of text files that could not be read', () => {
  it('names each file and what is wrong with it, in the person\'s language, and the page carries on with the other texts', async () => {
    const { catalog, problems } = buildCatalogWithProblems(
      {},
      { app: { '/w/app/messages/en.json': '{ "x": "ok" }', '/w/app/messages/es.json': '{ roto', '/w/app/messages/fr.json': 'null' } },
    )
    const fake = new FakeEngine()
    const view = (language: string) => (
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <I18nProvider language={language} appLanguage="en" catalog={catalog} problems={problems}>
          <Notices />
        </I18nProvider>
      </EngineProvider>
    )
    const { rerender } = render(view('en'))
    const section = await screen.findByRole('status', { name: /could not be read and were skipped/ })
    expect(within(section).getByText('app/messages/es.json')).toBeInTheDocument()
    expect(within(section).getByText('app/messages/fr.json')).toBeInTheDocument()
    expect(section).toHaveTextContent(/app\/messages\/es\.json is not valid JSON/)
    expect(section).toHaveTextContent(/app\/messages\/fr\.json must be a map of texts/)
    expect(within(section).queryByText('app/messages/en.json')).toBeNull()

    rerender(view('es'))
    expect(await screen.findByRole('status', { name: /no se pudieron leer y se saltaron/ })).toHaveTextContent(/app\/messages\/es\.json no es JSON válido/)
  })

  it('without problems there is no notice', async () => {
    const fake = new FakeEngine()
    render(
      <EngineProvider client={fake.client()} appId={fake.appId}>
        <I18nProvider language="en" appLanguage="en">
          <Notices />
        </I18nProvider>
      </EngineProvider>,
    )
    await screen.findByText('Notes', {}, { timeout: 100 }).catch(() => null)
    expect(screen.queryByRole('status', { name: /skipped/ })).toBeNull()
  })
})
