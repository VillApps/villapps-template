# Piezas hechas

La base trae cinco piezas ya dibujadas: un botón, una etiqueta (chip), una tarea por pasos, una lista larga y una
pantalla vacía. **Úsalas antes de escribir marcado o CSS propios.** Se ven bien en computadora y en celular, en claro y
en oscuro, en cualquier idioma, y `npm run check` no tiene nada que decir de ellas. Nunca necesitas una medida propia:
si vas a escribir un `padding`, un `height` o un `font-size`, detente y usa una pieza o una clase de la base.

Las cinco vienen de `@villapps/base`:

```text
import { Button, Chip, Steps, LongList, Empty } from '@villapps/base'
```

## Cuándo usar cada una

| La pantalla necesita… | Usa |
|---|---|
| una acción que la persona pulsa | `Button` |
| una etiqueta corta, una elección entre pocas, un filtro que se puede quitar | `Chip` |
| una tarea con varias partes, una a la vez | `Steps` |
| cientos o miles de filas | `LongList` |
| un lugar que todavía no tiene nada | `Empty` |

- **`Button`** acepta todo lo de un `<button>` normal (`onClick`, `disabled`, `type`…), menos `className` y `style`.
  `kind="primary"` es la acción que la persona vino a hacer: **uno por pantalla**. `kind="danger"` es para lo que borra o
  no se puede deshacer. Sin `kind` es un botón normal. `Steps` ya trae su propio botón principal (Siguiente,
  Terminar): en una pantalla con `Steps`, todos los demás botones son normales.
- **`Chip`** solo es una etiqueta. Con `onSelect` y `selected` es una opción que la persona enciende y apaga (un
  filtro). Con `onRemove` trae su propio botón «Quitar» (algo que eligió y puede retirar). Guarda lo seleccionado en el
  estado de la vista.
- **`Steps`** recibe `steps`, una lista de `{ title, content, canContinue }`, y `onFinish`. Muestra un paso a la vez con
  «Paso 2 de 3», Atrás, Siguiente y, en el último paso, Terminar. Con `canContinue: false` Siguiente (o Terminar) queda
  desactivado y dice por qué; omítelo cuando el paso siempre puede seguir. **Lo escrito en un paso sigue ahí cuando la
  persona vuelve atrás.** Guarda en el estado de la vista los valores que los pasos necesitan (para saber si un paso
  está completo y para usarlos en `onFinish`). Tras Terminar, el botón queda apagado para que nada se guarde dos veces; si guardar falla, muestra el error y vuelve a montar los pasos (una `key` nueva) para que la persona reintente.
- **`LongList`** recibe `items`, `rowKey` (una clave estable para cada elemento, como su id), `renderRow` (lo que
  muestra una fila) y `label` (su nombre para quien escucha la pantalla). Dibuja solo las filas a la vista, así que miles
  se desplazan con fluidez. **Una fila se dibuja de nuevo cuando cambia el objeto de su elemento o la vista se dibuja
  de nuevo con un `renderRow` nuevo** (así, una fila que muestra una selección de la vista sale bien). Para cambiar los
  datos de una fila, pon un objeto nuevo en su lugar (`{ ...item, done: true }`); cambiar un campo del mismo objeto no
  muestra nada. Nunca uses la posición como `rowKey`. Para una tabla de pocas filas, usa una tabla dentro de `<div className="table-wrap">`: `LongList` es para
  muchas.
- **`Empty`** recibe un `title` («Todavía no hay adjuntos.») y, si hay algo que hacer al respecto, una `action`, que es
  un `Button`.

## Reglas

- **Nada de `className`, `style` ni tamaño en una pieza.** No los acepta: el aspecto es de la base.
- **Los textos vienen de `app/messages`**, leídos con `t()` (`texts.md`). Nunca escribas un texto en la vista. Las
  palabras de las piezas («Paso 1 de 3», «Atrás», «Quitar») ya están en todos los idiomas.
- **Ninguna medida propia.** Para acomodar piezas usa las clases de la base: `field` (una etiqueta con su control),
  `control` (el campo o el selector), `list-tools` (una fila de botones o herramientas), `table-wrap` (una tabla que
  puede ser ancha) y `muted` (una nota). Más sobre ellas en `good-practices.md`.
- **Qué dicen las comprobaciones.** `npm run check` falla con una medida suelta en `app/` (`good-practices.md`,
  sección 3). `npm test` recorre cada vista propia y falla con dos botones principales a la vez, con una vista que se
  redibuja en reposo o con una que no monta: una pantalla hecha solo con piezas y clases pasa todo eso.

## Un ejemplo completo: una entrega por pasos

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

La pantalla de muestra de la base usa las cinco piezas juntas: `base/example/app/screens/sample/View.tsx`. Antes de
decir que la pantalla está lista: `check-your-work.md`.
