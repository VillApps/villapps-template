# Una acción cada cierto tiempo

Cómo hacer que una acción con código corra sola cada tantos minutos, horas o días (`triggers.every`). Pertenece a
`function.md`, que muestra cómo escribir la acción y cómo la aprueba el dueño.

«Cada hora, anota cuántos pedidos siguen abiertos.» Con `triggers.every` la acción corre sola, sin que nadie apriete
nada:

```json file=app/functions/count_open_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.count_open_orders",
  "title": { "en": "Count open orders", "es": "Contar pedidos abiertos" },
  "description": { "en": "Every hour, writes in its log how many orders are still open.", "es": "Cada hora, anota en su bitácora cuántos pedidos siguen abiertos." },
  "triggers": { "every": "1h" },
  "asks": { "queries": ["app.open_orders_count"] }
}
```

```js file=app/functions/count_open_orders/main.js
export default async function (ctx) {
  const answer = await ctx.query('app.open_orders_count', {})
  const open = answer.rows[0][0]
  ctx.log('open orders', open)
  return { open }
}
```

```json file=app/queries/open_orders_count.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.open_orders_count",
  "title": { "en": "Open orders", "es": "Pedidos abiertos" },
  "description": { "en": "How many orders are still open.", "es": "Cuántos pedidos siguen abiertos." },
  "sql": "select count(*)::integer as open from orders where status = 'open'"
}
```

- **Cuándo.** `every` es un número y `m` (minutos), `h` (horas) o `d` (días), como `"30m"`, `"6h"` o `"1d"`, hasta
  366 días. La acción corre en cuanto
  el dueño la aprueba y luego cada vez que pasa ese tiempo desde que empezó su última corrida programada. Corre
  mientras el motor corre, con la ventana de la app abierta o sin ella, y también en un servidor.
- **Una vez por periodo.** Si el motor estuvo apagado varios periodos, corre una vez al volver, no una por cada uno.
  Un reinicio nunca repite una corrida que ya empezó en su periodo, ni siquiera una que se cortó al pararse el motor
  (esa queda `interrupted`, con la razón `restart`). Mientras una corrida espera o corre, no empieza otra.
- **Con qué permisos.** Una corrida programada no la llama nadie, así que el dueño elige, al aprobarla, con qué grupo
  corre: el de la IA (`ai`) o el suyo (`owner`), siempre recortado a `asks`. No recibe entrada (`ctx.input` es `null`).
- **Qué se guarda.** Las últimas 200 corridas de cada acción, cada una con su resultado y su bitácora: escribe en la
  bitácora (`ctx.log`) lo que la persona querrá revisar después. El dueño o quien administra también puede correrla a
  mano, como cualquier acción (`function.md`); entonces tiene el mismo límite de tiempo que la programada:
  `timeout` es de 600 segundos por omisión y 3600 como máximo, en vez de 60 y 120.
- **En un servidor** el dueño la aprueba, como todo, desde el dispositivo administrador de la cuenta.
