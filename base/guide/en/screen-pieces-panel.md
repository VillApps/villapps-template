# A panel of your own under a capture screen's list

Some totals or buttons of your own under the list of a capture screen; part of `screen-pieces.md`. The screen says
`"panel": true` in its `screen.json`, and the panel is a `Panel.tsx` next to that file.

```tsx file=app/screens/deliveries/Panel.tsx
import { useT, type PanelProps } from '@villapps/base'

// Live: the records ticked in the list, and a way to read the list again.
export default function DeliveriesPanel({ selection, refresh }: PanelProps) {
  const t = useT()
  return (
    <p>
      {t('deliveries.selected', { n: selection.ids.length })}{' '}
      <button type="button" onClick={refresh}>
        {t('deliveries.refresh')}
      </button>
    </p>
  )
}
```

```json fragment=messages
{
  "deliveries.selected": "{n} deliveries selected",
  "deliveries.selected.one": "{n} delivery selected",
  "deliveries.refresh": "Read again"
}
```

It is page code, like a `View.tsx` (`own-view.md`): it reads with `useQuery` and acts with the same permissions. To do
something with the ticked records, use an action with code (`function.md`).
