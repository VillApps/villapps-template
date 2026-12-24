# Una acción cuando se guarda un registro

Los plazos indicados corresponden a una app sin perfil de recursos. Consulta `function-ctx.md` para ajustarlos en `app/limits.json`.

Cómo hacer que una acción con código corra sola después de que un registro de una pantalla se crea, se edita o se
borra (`triggers.on`). Pertenece a `function.md`, que muestra cómo escribir la acción, la pantalla de pedidos
`app.orders` y cómo la aprueba el dueño.

«Cada pedido nuevo pide una cotización al servicio de envíos y la guarda.» Con `triggers.on` la acción corre sola
después de que se guarda un registro de una pantalla, sin que nadie apriete nada:

```json file=app/functions/quote_new_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.quote_new_orders",
  "title": { "en": "Quote new orders", "es": "Cotizar pedidos nuevos" },
  "description": { "en": "For each new order, asks the shipping service for a quote and keeps its answer.", "es": "Por cada pedido nuevo, pide una cotización al servicio de envíos y guarda su respuesta." },
  "triggers": { "on": [{ "screen": "app.orders", "events": ["create"] }] },
  "asks": {
    "hosts": ["api.example.com:443"],
    "writes": [{ "screen": "app.shipping_quotes", "actions": ["create"] }]
  }
}
```

```js file=app/functions/quote_new_orders/main.js
export default async function (ctx) {
  let quoted = 0
  for (const change of ctx.event.changes) {
    for (const order of change.records) {
      if (ctx.cancelled()) return ctx.log('stopped after', quoted)
      const customer = encodeURIComponent(order.customer)
      const answer = await ctx.http(`https://api.example.com/v1/quotes?customer=${customer}`, {
        headers: { accept: 'application/json' },
      })
      if (answer.status !== 200) throw new Error(`The shipping service answered ${answer.status}`)
      await ctx.records.create('app.shipping_quotes', { order: order.id, quote: answer.body.slice(0, 500) })
      quoted += 1
    }
  }
  ctx.log('quoted', quoted)
  return { quoted }
}
```

```json file=app/screens/shipping_quotes/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.shipping_quotes",
  "title": { "en": "Shipping quotes", "es": "Cotizaciones de envío" },
  "table": "shipping_quotes",
  "fields": [
    { "name": "order", "label": { "en": "Order", "es": "Pedido" }, "type": "relation", "relation": { "screen": "app.orders", "display": ["customer"] }, "required": true },
    { "name": "quote", "label": { "en": "Quote", "es": "Cotización" }, "type": "text", "max": 500 }
  ],
  "list": { "columns": ["id", "order", "quote"], "order": { "column": "id", "dir": "desc" } }
}
```

- **Cuándo.** `on` lista pantallas y lo que pasa con sus registros: `create` (alta), `edit` (edición), `delete`
  (baja) o `reload` (la carga única llenó la tabla entera, o lo hizo una carga de modo `replace`: `load.md`). La acción corre después de que el cambio quedó guardado,
  mientras el motor corre, con la ventana de la app abierta o sin ella, **lo guarde quien lo guarde**: una persona en
  una pantalla, una IA, un lote, la carga única, una carga de Excel o CSV u otra acción.
- **Una corrida por guardado, no una por registro.** Un guardado de muchos registros a la vez (un lote de hasta 100,
  una carga) es una sola corrida con todos. Recorre siempre `ctx.event.changes` y los `records` de cada uno, como
  arriba.
- **Qué trae `ctx.event`.** `type` (en todo `ctx.event`; aquí siempre `change`), `link` (1, o más cuando la corrió lo que escribió otra acción), `by` (quién guardó:
  `owner`, `ai`, `ai:<nombre>`, `person:<cuenta>`), `function` (la acción que lo guardó, o `null`) y `changes`, uno por
  pantalla y clase: `{ screen, event, count, records }`. En `records` cada registro llega como en `ctx.selection` (su
  `id` y sus campos por nombre), solo con lo que el grupo de la acción puede ver: en `create` y `edit`, el registro
  como está ahora (un `edit` trae además `fields`, los campos que cambiaron); en `delete`, el registro como estaba; en
  `reload`, ninguno (solo `count`). A una corrida llegan a lo más `action_max_records` registros (1 000 por omisión) y un
  guardado de más de `change_max_records` (2 000) trae solo la cuenta; los dos se suben en `limits.md`. Si `count` es
  mayor, lee los demás con una consulta.
- **Con qué permisos.** Nadie la llama, así que, como en una programada, el dueño elige al aprobarla con qué grupo
  corre (`ai` u `owner`), siempre recortado a `asks`. No recibe entrada (`ctx.input` es `null`) y tiene el límite de
  tiempo de una corrida que alguien inicia (`timeout`, 60 s por omisión, 120 como máximo).
- **El guardado no se deshace.** El registro ya está guardado cuando la acción corre: si la acción falla, el registro
  se queda y el dueño ve, en la pantalla del motor, el último cambio con el que no corrió o falló, y por qué. Una
  acción no puede rechazar ni deshacer un guardado; para eso usa las reglas de la pantalla (`capture-screen.md`).
- **Sin ciclos.** Lo que una acción escribe nunca vuelve a correr esa misma acción. Cuando unas acciones corren a
  otras (una escribe lo que otra escucha), la cadena corre hasta su tercer eslabón; el cuarto no corre y su corrida lo
  dice (`function_chain_limit`). No armes una cadena de más de tres.
- **Reinicios.** Un cambio guardado justo antes de que el motor se detuviera corre su acción cuando el motor vuelve a
  arrancar; una corrida que cortó la detención queda `interrupted` (razón `restart`) y no se repite.
