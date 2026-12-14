# Testing an action with code

How to test an action with code with no engine, and what those tests do not check. It belongs to `function.md`, whose
action `app.charge_orders` (a button on the `app.orders` list with `selection: "many"`) is the one tested here.

`npm test -- app/functions/charge_orders` runs with no engine and no code: `FakeEngine.defineFunction(id, {title,
input, buttons})` registers the action as its file declares it and `FakeEngine.answerFunction(id, answer, { progress,
fail })` fixes what its code returns (a value, or a function of `(input, selection)`), the progress it shows and, if
you want, how it ends badly (`fail: { name, message }` or `fail: { interrupted: 'deadline' }`). It does what the engine
does around the code: checks the input against `input`, refuses a selection for a screen with no button, a denied
action (`403`) and one not approved (`409`). **It does not run `main.js`**: the code is checked by approving the action
and running it once in the app.

```ts file=app/functions/charge_orders/function.test.ts
import { describe, expect, it } from 'vitest'
import { FunctionRunError, functions } from '@villapps/base'
import { FakeEngine } from '@villapps/base/testing'
import charge from './function.json'

function engine() {
  const fake = new FakeEngine()
  fake.defineFunction(charge.id, { title: charge.title, buttons: charge.triggers.buttons })
  return { fake, api: functions(fake.client(), fake.appId) }
}

describe('charge orders', () => {
  it('is offered on the orders list, and runs with the chosen records', async () => {
    const { fake, api } = engine()
    fake.answerFunction(charge.id, (_input, selection) => ({ charged: selection!.ids.length, skipped: 0 }), { progress: [{ charged: 1, of: 2 }] })
    const [available] = await api.available()
    expect(available!.buttons).toEqual([{ screen: 'app.orders', label: 'Charge', selection: 'many' }])
    const seen: unknown[] = []
    const result = await api.runAndWait(charge.id, { selection: { screen: 'app.orders', ids: [1, 2] }, onProgress: (p) => seen.push(p), pollMs: 1 })
    expect(result).toEqual({ charged: 2, skipped: 0 })
    expect(seen).toEqual([{ charged: 1, of: 2 }])
  })

  it('a failure of the code comes with its name', async () => {
    const { fake, api } = engine()
    fake.answerFunction(charge.id, null, { fail: { name: 'RangeError', message: 'Too many orders' } })
    const error = await api.runAndWait(charge.id, { pollMs: 1 }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FunctionRunError)
    expect((error as FunctionRunError).errorName).toBe('RangeError')
  })
})
```

To see the list button, `renderApp(fake)` from `@villapps/base/testing` draws the whole app against the fake engine
(`ready-pieces-example.md` shows tests like that).
