# Correr una acción con código desde una vista propia

Un botón de una vista propia que corre una acción con código y muestra su resultado; parte de `own-view.md`. Una vista
propia es el `View.tsx` de una pantalla con `"view": "custom"`, y sus textos van en `app/messages` (`texts.md`).

Una vista también puede correr una acción con código (`app/functions/<nombre>/`, ve `function.md`) con datos propios.
`useFunction()` da `runAndWait(id, { input, onProgress, signal })`: corre la acción, la espera y devuelve su resultado.
Lanza `FunctionRunError` cuando el código falló (`errorName` es el nombre de lo que lanzó) o la corrida se interrumpió
(`reason`), y el error del motor cuando se negó a empezar (la acción no está aprobada o no está concedida, o la entrada
no cuadra con lo que declara `function.json`).

```tsx file=app/screens/risk_board/ApplyDiscount.tsx
import { useState } from 'react'
import { EngineError, EngineErrorNotice, FunctionRunError, useFunction, useT } from '@villapps/base'

export function ApplyDiscount({ percent }: { percent: number }) {
  const t = useT()
  const { runAndWait } = useFunction()
  const [state, setState] = useState<{ kind: 'idle' | 'running' } | { kind: 'done'; changed: number } | { kind: 'failed'; message: string } | { kind: 'refused'; error: EngineError }>({ kind: 'idle' })

  async function apply() {
    setState({ kind: 'running' })
    try {
      const result = await runAndWait<{ changed: number }>('app.apply_discount', { input: { percent } })
      setState({ kind: 'done', changed: result.changed })
    } catch (e) {
      if (e instanceof FunctionRunError) setState({ kind: 'failed', message: e.errorName ? `${e.errorName}: ${e.message}` : e.message })
      else if (e instanceof EngineError) setState({ kind: 'refused', error: e })
      else throw e
    }
  }

  return (
    <div>
      <button type="button" disabled={state.kind === 'running'} onClick={apply}>
        {t('risk_board.discount')}
      </button>
      {state.kind === 'done' ? <p role="status">{t('risk_board.discounted', { n: state.changed })}</p> : null}
      {state.kind === 'failed' ? <p role="alert">{state.message}</p> : null}
      {state.kind === 'refused' ? <EngineErrorNotice error={state.error} /> : null}
    </div>
  )
}
```

```json fragment=messages
{
  "risk_board.discount": "Apply discount",
  "risk_board.discounted": "{n} tasks updated."
}
```
