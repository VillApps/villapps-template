# Un panel propio bajo la lista de una pantalla de captura

Unas cuentas o botones propios bajo la lista de una pantalla de captura; parte de `screen-pieces.md`. La pantalla dice
`"panel": true` en su `screen.json`, y el panel es un `Panel.tsx` junto a ese archivo.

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

Es código de página, como una `View.tsx` (`own-view.md`): lee con `useQuery` y actúa con los mismos permisos. Para hacer
algo con los registros marcados, usa una acción con código (`function.md`).
