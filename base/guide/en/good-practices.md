# Good practices for screens

Read this before you write a `View.tsx` or a stylesheet of your own (`own-view.md`). The base looks the same in every
app because every measure has a name; a screen that uses the names, few words and one clear action looks right with no
extra work, and `npm run check` and `npm test` tell you when it does not. The person who asked for the screen may not
be a programmer: they want something they can use at once.

## 1. Compact and few words

- **A work screen is compact.** Lists, forms and reports show as much as fits without scrolling: low rows and
  controls, little air. Do not add height or padding to "make it breathe". The base sets the control height itself: 32px
  on a computer and 44px on touch (`pointer: coarse`, the phone included). Use `var(--control-height)` and it is right
  on both.
- **Use the base's pieces first** (`Button`, `Chip`, `Steps`, `LongList`, `Empty`: `ready-pieces.md`), then its classes (`screen-header`, `list-tools`, `field`, `control`, `table-wrap`, `muted`,
  `primary`, `danger`); the example app has a sample screen that uses only them (`base/example/app/screens/sample/`).
- **Few words.** A button or a menu text has up to 4 words ("Save", "Add a line", "Send to Ana"); a sentence, up to
  20. One idea per screen: if you need a second idea, it is a second screen.
- **Texts are never written in the view.** Put them in `app/messages/<language>.json` and read them with `t(...)`
  (`texts.md`): the limits count the words of each language.

## 2. Steps

When a task has several parts (an order with client, lines and payment), show **one step at a time**: use the `Steps`
piece. It says where the person is ("Step 2 of 3"), brings Back, Next and Finish, and its Next / Finish is the one
primary button of the screen. It keeps what was written in a step when the person goes back. Do not make the steps by
hand: the piece and its props are in `ready-pieces.md`, a complete example in `ready-pieces-example.md`. The minimal
use:

```tsx file=app/screens/new_order/View.tsx
import { useState } from 'react'
import { Steps, useT } from '@villapps/base'
import { Clock } from './Clock'

export default function NewOrder() {
  const t = useT()
  const [client, setClient] = useState('')
  const [saved, setSaved] = useState(false)

  const steps = [
    {
      title: t('new_order.client'),
      canContinue: client.trim() !== '',
      content: (
        <div className="field">
          <label htmlFor="new-order-client">{t('new_order.client_label')}</label>
          <input id="new-order-client" className="control" type="text" value={client} onChange={(e) => setClient(e.target.value)} />
        </div>
      ),
    },
    { title: t('new_order.payment'), content: <p>{t('new_order.payment_label')}</p> },
  ]

  return (
    <div className="new-order">
      <header className="screen-header">
        <h1>{t('new_order.title')}</h1>
        <Clock />
      </header>
      {saved ? <p role="status">{t('new_order.saved')}</p> : null}
      <Steps steps={steps} onFinish={() => setSaved(true)} />
    </div>
  )
}
```

```json fragment=messages
{
  "new_order.title": "New order",
  "new_order.client": "Client",
  "new_order.client_label": "Who is it for?",
  "new_order.payment": "Payment",
  "new_order.payment_label": "How do they pay?",
  "new_order.saved": "Order saved."
}
```

## 3. Measures by name

Every padding, margin, gap, font size, height and radius comes from a name of the base (`:root` of
`base/ui/src/styles.css`). The values may change in a later version; the names stay.

| Name | Value | Use it for |
|---|---|---|
| `--space-1` | 2px | a hair of air between tight things |
| `--space-2` | 4px | inside a chip or a small badge |
| `--space-3` | 8px | the usual gap between controls and inside a card |
| `--space-4` | 12px | between fields and the padding of a block |
| `--space-5` | 16px | between sections |
| `--space-6` | 24px | the margin around a whole screen |
| `--text-small` | 13px | notes, hints, table captions |
| `--text-body` | 15px | the text of the screen |
| `--text-strong` | 14px | buttons and labels |
| `--text-title` | 18px | the title of a block |
| `--text-display` | 28px | one big figure or the title of the screen |
| `--control-height` | 32px (44px on touch) | the height of a button, field or select |
| `--row-pad` | 6px (12px on touch) | the vertical padding of a list or table row |
| `--radius` | 2px | the corners of anything |

**What `npm run check` looks at**, in `app/**/*.css` and in the styles of the views and code of `app/` (`style={{…}}`,
a style object kept in a constant or typed `CSSProperties`): padding, margin, gap, `top`/`right`/`bottom`/`left`/`inset`,
font size, height and radius. There only the names, `0`, percentages, `auto`, unitless values and the units of the
window (`vh`, `vw`; not for font size) are allowed; inside `calc()` a 1 to 3px edge can go next to a name. The base's
names are not redefined by an app (`--space-3: 10px` is a finding). **What is free:** widths and grid columns, borders
of 1 to 3px, shadows and the breakpoints of `@media`.

Wrong, and right (a `style` in a view and a stylesheet):

```text
style={{ padding: 8, fontSize: 14 }}              wrong
style={{ padding: 'var(--space-3)', fontSize: 'var(--text-strong)' }}   right

.board li { padding: 0.5rem 0.75rem; border-radius: 4px; }   wrong
.board li { padding: var(--space-3) var(--space-4); border-radius: var(--radius); }   right

.board { gap: 10px; }                              wrong: pick --space-3 (8) or --space-4 (12)
.board { width: 320px; border: 1px solid var(--border); }   right: widths and thin borders are free
```

**A measure of your own** is allowed only when none of the names fits and you can say why. Write the reason on the same
line, in a comment: `/* own-measure: the logo is 120px by design */` in CSS and `// own-measure: <reason>` in a view.
Without a reason it does not count. Ask yourself first whether a name fits: nearly always one does.

## 4. One primary button, quiet while idle

- **One `primary` button per screen**: the one action the person came to do. Everything else is a normal button, and a
  destructive one is `danger`.
- **An idle screen redraws nothing.** A clock, a countdown or any timer re-renders only its own small component, never
  the whole screen: keep its state in a small child, as `Clock` does, and never in the view. Do not poll data: `useQuery`
  already updates itself (`own-view.md`).

```tsx file=app/screens/new_order/Clock.tsx
import { useEffect, useState } from 'react'

/** Its own state: only this small component redraws each second, not the screen that holds it. */
export function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <span className="muted">{now.toLocaleTimeString()}</span>
}
```

## More

- `good-practices-check.md` — what `npm run check` and `npm test` say about a screen (a loose measure, a long text, two
  primary buttons, a screen that redraws while idle) and what to do with each.
