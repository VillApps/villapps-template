# Ready-made pieces

The base brings five pieces already drawn: a button, a chip, a task in steps, a long list and an empty screen. **Use
them before writing your own markup or CSS.** They look right on a computer and on a phone, in light and dark, in every
language, and `npm run check` has nothing to say about them. You never need a measure of your own: if you are about to
write a `padding`, a `height` or a `font-size`, stop and use a piece or a class of the base.

All five come from `@villapps/base`:

```text
import { Button, Chip, Steps, LongList, Empty } from '@villapps/base'
```

## When to use each one

| The screen needs… | Use |
|---|---|
| an action the person presses | `Button` |
| a short label, a choice among a few, a filter they can take off | `Chip` |
| a task with several parts, one at a time | `Steps` |
| hundreds or thousands of rows | `LongList` |
| a place that has nothing yet | `Empty` |

- **`Button`** takes everything a normal `<button>` takes (`onClick`, `disabled`, `type`…), except `className` and
  `style`. `kind="primary"` is the one action the person came to do: **one per screen**. `kind="danger"` is for what
  deletes or cannot be undone. With no `kind` it is a normal button. `Steps` already brings its own primary button
  (Next, Finish): in a screen with `Steps`, every other button is normal.
- **`Chip`** is a label by itself. With `onSelect` and `selected` it is a choice the person can switch on and off (a
  filter). With `onRemove` it brings its own "Remove" button (something they picked and can take off). Keep what is
  selected in the state of the view.
- **`Steps`** takes `steps`, a list of `{ title, content, canContinue }`, and `onFinish`. It shows one step at a
  time with "Step 2 of 3", Back, Next and, on the last step, Finish. `canContinue: false` keeps Next (or Finish)
  disabled and says why; leave it out when the step can always go on. **What was written in a step is still there when
  the person goes back.** Keep the values the steps need (to know if a step is complete, and to use them in
  `onFinish`) in the state of the view. After Finish, the button stays off so nothing is saved twice; if saving fails, show the error and mount the steps again (a new `key`) to let the person retry.
- **`LongList`** takes `items`, `rowKey` (a stable key for each item, such as its id), `renderRow` (what one row shows)
  and `label` (its name for whoever listens to the screen). It draws only the rows in view, so thousands scroll
  smoothly. **A row is drawn again when its item object changes or the view draws again with a new `renderRow`** (so a
  row that shows a selection of the view is right). To change a row's data, put a new object in its place
  (`{ ...item, done: true }`); changing a field of the same object shows nothing. Never use the position as `rowKey`. For a table of a few rows, use a
  table inside `<div className="table-wrap">`: `LongList` is for many.
- **`Empty`** takes a `title` ("No attachments yet.") and, if there is something to do about it, an `action`, which is
  a `Button`.

## Rules

- **No `className`, `style` or size on a piece.** It does not take them: the look is the base's.
- **Texts come from `app/messages`**, read with `t()` (`texts.md`). Never write a text in the view. The pieces' own
  words ("Step 1 of 3", "Back", "Remove") are already in every language.
- **No measure of your own.** To lay pieces out, use the classes of the base: `field` (a label with its control),
  `control` (the input or select itself), `list-tools` (a row of buttons or tools), `table-wrap` (a table that may be
  wide) and `muted` (a note). More on them in `good-practices.md`.
- **What the checks say.** `npm run check` fails on a loose measure in `app/` (`good-practices.md`, section 3).
  `npm test` sweeps every custom view and fails on two primary buttons at once, on a view that redraws while idle or
  on one that does not mount: a screen made only with pieces and classes passes all of it.

## A complete example: a delivery in steps

A new delivery is captured in three steps: client, lines and confirm. It uses `Steps`, `Chip`, `Empty` and `Button`
and not one measure of its own. The screen is `"view": "custom"` (`own-view.md`); its menu entry is made as in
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

Put the same keys in `app/messages/es.json` with the Spanish text. This view only shows and keeps the capture in its
state; to save it as records, the usual way is a capture screen (`capture-screen.md`) or an action (`function.md`).

Its test opens the screen from the menu and goes through the steps, with the fake engine of `@villapps/base/testing`
(`check-your-work.md`, section 3):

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

The base's own sample screen uses all five pieces together: `base/example/app/screens/sample/View.tsx`. Before you say
the screen is done: `check-your-work.md`.
