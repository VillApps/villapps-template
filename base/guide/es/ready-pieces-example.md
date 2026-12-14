# Piezas hechas: un ejemplo completo

Una pantalla entera hecha solo con las piezas de la base (de `@villapps/base`), con sus textos y su prueba; parte de
`ready-pieces.md`.

Una entrega nueva se captura en tres pasos: cliente, líneas y confirmar. Usa `Steps`, `Chip`, `Empty` y `Button` y
ninguna medida propia. La pantalla es `"view": "custom"` (`own-view.md`); su entrada de menú se hace como en
`capture-screen.md`.

```json file=app/screens/new_delivery/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.new_delivery",
  "title": { "en": "New delivery", "es": "Nueva entrega" },
  "view": "custom"
}
```

```tsx file=app/screens/new_delivery/View.tsx
import { useState } from 'react'
import { Button, Chip, Empty, Steps, useI18n, useT, type ViewProps } from '@villapps/base'

export default function NewDelivery({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const [client, setClient] = useState('')
  const [line, setLine] = useState('')
  const [lines, setLines] = useState<{ id: number; text: string }[]>([])
  const [saved, setSaved] = useState<string | null>(null)

  function addLine() {
    setLines((now) => [...now, { id: (now.at(-1)?.id ?? 0) + 1, text: line.trim() }])
    setLine('')
  }

  const steps = [
    {
      title: t('new_delivery.step_client'),
      canContinue: client.trim() !== '',
      content: (
        <div className="field">
          <label htmlFor="new-delivery-client">{t('new_delivery.client')}</label>
          <input id="new-delivery-client" className="control" type="text" value={client} onChange={(e) => setClient(e.target.value)} />
        </div>
      ),
    },
    {
      title: t('new_delivery.step_lines'),
      canContinue: lines.length > 0,
      content: (
        <>
          <div className="field">
            <label htmlFor="new-delivery-line">{t('new_delivery.line')}</label>
            <input id="new-delivery-line" className="control" type="text" value={line} onChange={(e) => setLine(e.target.value)} />
          </div>
          <div className="list-tools">
            <Button disabled={line.trim() === ''} onClick={addLine}>
              {t('new_delivery.add')}
            </Button>
          </div>
          {lines.length === 0 ? (
            <Empty title={t('new_delivery.no_lines')} />
          ) : (
            <div role="group" aria-label={t('new_delivery.lines')}>
              {lines.map((each) => (
                <Chip key={each.id} onRemove={() => setLines((now) => now.filter((other) => other.id !== each.id))}>
                  {each.text}
                </Chip>
              ))}
            </div>
          )}
        </>
      ),
    },
    {
      title: t('new_delivery.step_confirm'),
      content: <p>{t('new_delivery.summary', { client, n: lines.length })}</p>,
    },
  ]

  return (
    <div className="new-delivery">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {saved ? <p role="status">{saved}</p> : null}
      <Steps steps={steps} onFinish={() => setSaved(t('new_delivery.saved', { client }))} />
    </div>
  )
}
```

```json fragment=messages
{
  "new_delivery.step_client": "Client",
  "new_delivery.step_lines": "Lines",
  "new_delivery.step_confirm": "Confirm",
  "new_delivery.client": "Client name",
  "new_delivery.line": "Line",
  "new_delivery.lines": "Delivery lines",
  "new_delivery.add": "Add line",
  "new_delivery.no_lines": "No lines yet.",
  "new_delivery.summary": "{client} · lines: {n}",
  "new_delivery.saved": "Delivery saved for {client}."
}
```

Pon las mismas claves en `app/messages/es.json` con el texto en español. Esta vista solo muestra y guarda la captura
en su estado; para guardarla como registros, lo usual es una pantalla de captura (`capture-screen.md`) o una acción
(`function.md`).

Su prueba abre la pantalla desde el menú y recorre los pasos, con el motor falso de `@villapps/base/testing`
(`check-your-work.md`, sección 3):

```tsx file=app/screens/new_delivery/View.test.tsx
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { atomEntry, FakeEngine, renderApp } from '@villapps/base/testing'
import newDelivery from './screen.json'

describe('new delivery', () => {
  it('goes step by step and keeps what was written', async () => {
    const fake = new FakeEngine()
    fake.atoms.push(atomEntry({ kind: 'screen', id: 'app.new_delivery', ref: 'screen:app.new_delivery' as never, file: 'app/screens/new_delivery/screen.json', definition: newDelivery as never }))
    ;(fake.entry('app.main').definition as unknown as { entries: unknown[] }).entries.push({ label: { en: 'New delivery', es: 'Nueva entrega' }, screen: 'app.new_delivery' })
    renderApp(fake)
    const user = userEvent.setup()
    await user.click(within(await screen.findByRole('navigation')).getByRole('link', { name: /New delivery/ }))
    await screen.findByRole('heading', { level: 1, name: 'New delivery' })

    // The first step does not go on without a client.
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await user.type(screen.getByLabelText('Client name'), 'Iris')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    // The second one needs a line; the chips take them off.
    expect(screen.getByText('No lines yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await user.type(screen.getByLabelText('Line'), 'Boxes')
    await user.click(screen.getByRole('button', { name: 'Add line' }))
    await user.type(screen.getByLabelText('Line'), 'Pens')
    await user.click(screen.getByRole('button', { name: 'Add line' }))
    await user.click(screen.getByRole('button', { name: 'Remove Pens' }))
    expect(within(screen.getByRole('group', { name: 'Delivery lines' })).getAllByRole('button')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Iris · lines: 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(screen.getByRole('status')).toHaveTextContent('Delivery saved for Iris.')
  })
})
```
