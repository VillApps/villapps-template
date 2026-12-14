# Running an action with code from an own view

A button of an own view that runs an action with code and shows its result; part of `own-view.md`. An own view is
the `View.tsx` of a screen with `"view": "custom"`, and its texts go in `app/messages` (`texts.md`).

A view can also run an action with code (`app/functions/<name>/`, see `function.md`) with data of its own. `useFunction()`
gives `runAndWait(id, { input, onProgress, signal })`: it runs the action, waits for it and returns its result. It throws
`FunctionRunError` when the code failed (`errorName` is the name of what it threw) or the run was interrupted
(`reason`), and the engine's error when it refused to start (the action is not approved or not granted, or the input
does not fit what `function.json` declares).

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
