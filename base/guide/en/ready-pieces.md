# Ready-made pieces

The base brings five pieces already drawn: a button, a chip, a task in steps, a long list and an empty screen. **Use
them before writing your own markup or CSS.** They look right on a computer and on a phone, in light and dark, in every
language, and `npm run check` has nothing to say about them. You never need a measure of your own: if you are about to
write a `padding`, a `height` or a `font-size`, stop and use a piece or a class of the base.

All five come from `@villapps/base`:

```text
import { Button, Chip, Steps, LongList, Empty } from '@villapps/base'
```

Inside a `View.tsx`, with its texts read with `t()`, they look like this:

```text
<Empty title={t('files.none')} action={<Button kind="primary" onClick={attach}>{t('files.attach')}</Button>} />
<Chip selected={onlyOpen} onSelect={() => setOnlyOpen(!onlyOpen)}>{t('tasks.only_open')}</Chip>
<LongList items={tasks} rowKey={(task) => task.id} renderRow={(task) => task.title} label={t('tasks.list')} />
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

The base's own sample screen uses all five pieces together: `base/example/app/screens/sample/View.tsx`. Before you say
the screen is done: `check-your-work.md`.

## More

- `ready-pieces-example.md` — a complete screen made only with pieces: a delivery captured in steps, with its texts
  and its test.
