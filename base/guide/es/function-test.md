# Probar una acción con código

Cómo probar una acción con código sin motor, y lo que esas pruebas no comprueban. Pertenece a `function.md`, cuya
acción `app.charge_orders` (un botón en la lista de `app.orders` con `selection: "many"`) es la que se prueba aquí.

`npm test -- app/functions/charge_orders` corre sin motor y sin código: `FakeEngine.defineFunction(id, {title, input,
buttons})` registra la acción como la declara su archivo y `FakeEngine.answerFunction(id, answer, { progress, fail })`
fija lo que devuelve su código (un valor, o una función de `(input, selection)`), el avance que muestra y, si quieres,
cómo termina mal (`fail: { name, message }` o `fail: { interrupted: 'deadline' }`). Hace lo que el motor hace
alrededor del código: comprueba la entrada contra `input`, rechaza una selección de una pantalla sin botón, una acción
negada (`403`) y una sin aprobar (`409`). **No corre `main.js`**: el código se comprueba aprobando la acción y
corriéndola una vez en la app.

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

Para ver el botón de la lista, `renderApp(fake)` de `@villapps/base/testing` dibuja la app entera contra el motor de
mentira (`ready-pieces-example.md` muestra pruebas así).
