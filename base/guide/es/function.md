# Una acción con código

Los plazos indicados corresponden a una app sin perfil de recursos. Consulta `function-ctx.md` para ajustarlos en `app/limits.json`.

Cómo agregar una acción que corre tu JavaScript y correrla desde un botón de una lista o una vista propia; lo demás está
en «Más».

«Cobra los pedidos elegidos». Cuando la app tiene que **hacer algo que solo el código puede hacer** (cambiar muchos
registros con una regla, correr un cálculo, recorrer un ciclo largo) y no lo hace una pantalla, una consulta ni un paso
de IA, el pedido es una **acción con código** (un átomo `function`): un archivo de JavaScript que el motor corre en un
proceso aparte, sin acceso propio a nada. También puede correr sola (cada cierto tiempo, cuando se guarda un registro,
cuando alguien entra), y una IA conectada puede correrla como herramienta (`ai-tool.md`).

- El código nunca toca la base de datos ni el disco. Todo lo que lee y escribe pasa por el motor, con los permisos de
  **quien la corre**, recortados a lo que la acción pide (`asks`).
- **La aprueba el dueño** (sección 3). Ni tú (la IA) ni la página pueden: di en palabras llanas que espera al dueño y
  qué pedirá.
- Usa código solo cuando ningún átomo lo hace: una pantalla de captura guarda, una consulta lee, un paso de IA juzga.

## 1. La acción

`app/functions/<nombre>/function.json` y, junto a él, `main.js`. El id es `app.<nombre>`.

```json file=app/functions/charge_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.charge_orders",
  "title": { "en": "Charge orders", "es": "Cobrar pedidos" },
  "description": { "en": "Marks the chosen orders as charged.", "es": "Marca los pedidos elegidos como cobrados." },
  "timeout": 90,
  "triggers": {
    "buttons": [
      { "screen": "app.orders", "label": { "en": "Charge", "es": "Cobrar" }, "selection": "many" }
    ]
  },
  "asks": {
    "writes": [{ "screen": "app.orders", "actions": ["edit"] }]
  }
}
```

Los pedidos vienen de una pantalla de captura (`capture-screen.md`):

```json file=app/screens/orders/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.orders",
  "title": { "en": "Orders", "es": "Pedidos" },
  "table": "orders",
  "fields": [
    { "name": "customer", "label": { "en": "Customer", "es": "Cliente" }, "type": "text", "required": true, "max": 120 },
    { "name": "status", "label": { "en": "Status", "es": "Estado" }, "type": "choice", "options": ["open", "charged"], "default": "open" }
  ],
  "list": { "columns": ["id", "customer", "status"], "order": { "column": "id", "dir": "desc" } }
}
```

- `title` y `description` dicen qué hace la acción, para la persona. El dueño los ve aparte de lo que el motor deduce de
  `asks`, así que escribe lo que el código de verdad hace.
- `input` es la forma de los datos que da quien llama (un JSON Schema acotado: `type`, `properties`, `required`,
  `enum`, límites; sin `$ref`, `pattern` ni `format`), con los niveles que necesite. Una entrada que no cuadra se rechaza antes de
  que arranque el código. Sin `input`, la acción no recibe ninguna.
- `triggers.buttons` pone un botón en la lista de una pantalla de captura. `selection` es `none` (sin registros), `one`
  o `many` (los registros que la persona eligió). Un botón no manda entrada (`null`), así que una acción con botón no
  declara `input`; si además se llama con entrada desde otro lado, su `input` debe admitir `null`
  (`"type": ["object", "null"]`), o cada pulsación se rechaza con `function_input_invalid`.
- `triggers.every`, `triggers.on` y `triggers.entries` la corren sola: mira «Más».
- `timeout`: segundos de una corrida, 60 por omisión y 120 como máximo cuando alguien la inicia; una corrida
  programada tiene 600 por omisión y 3600 como máximo.
- Cada propiedad, con su regla: `reference/function.md`.

## 2. El código

`main.js` es **un solo módulo**: sin `import`, hasta 1 MiB (`limits.md`), UTF-8, con una `async function (ctx)` por omisión. Si la
acción necesita una librería o varios archivos, escribe `index.js` en su lugar (`function-libraries.md`). Lo que
devuelve (cualquier cosa que sea JSON) es el resultado de la corrida; si lanza un error, la corrida falla y el error
conserva su nombre y su mensaje.

```js file=app/functions/charge_orders/main.js
export default async function (ctx) {
  const orders = ctx.selection.records
  let charged = 0
  for (const order of orders) {
    if (ctx.cancelled()) break
    await ctx.records.update('app.orders', order.id, { status: 'charged' })
    charged += 1
    ctx.progress({ charged, of: orders.length })
  }
  ctx.log('charged', charged)
  return { charged, skipped: orders.length - charged }
}
```

Todo lo que trae `ctx`, lo que puede listar `asks` y los límites de una corrida: `function-ctx.md`. No uses nada que no
esté ahí.

## 3. Quién la aprueba

- **La aprueba el dueño**, exactamente lo que pide, en la pantalla del motor, que muestra en palabras llanas qué lee,
  qué escribe, a dónde sale, qué llaves usa y cuándo corre, aparte de los textos que tú escribiste. Mientras no, la
  corrida contesta `409` con la regla `function_not_approved`.
- **Todo cambio espera de nuevo.** Editar `main.js` o `function.json`, el texto de una consulta que pide o cambiarle el
  nombre la devuelve a esperar aprobación. Dile a la persona que la apruebe otra vez tras cada cambio.
- **Nadie más la aprueba.** Ni la IA, ni una página de la app, ni una prueba. No busques cómo saltarlo.
- **Corre con los permisos de quien la corre.** Una persona que no puede editar pedidos recibe la negativa aunque la
  acción lo pida, y la acción nunca hace más que su `asks` aunque la persona pueda más.
- **Cerrar la ventana no detiene lo que ya corre**; quitar el acceso, el permiso o la aprobación, sí
  (`permission_denied`).

## 4. El botón en una lista

No hay nada que escribir en la pantalla: la base dibuja, en la lista de `app.orders`, un botón con el `label` de cada
acción que la persona puede correr, y solo entonces (una acción sin aprobar, o no concedida a esa persona, no muestra
botón). Correrla es la concesión `function:app.charge_orders` (o la de la app entera): la página actúa con los permisos
de la IA, así que la necesita el grupo `ai` y, para un invitado, también su grupo (`people.md`); además debe ver la
pantalla de la lista. Solo la persona la concede, en las pantallas del motor: pon ese átomo en los `suggested_grants` de
la acción para que se le sugiera (`permissions.md`); sin la concesión, nadie ve el botón. Con `selection: "many"` la
lista trae una casilla por fila y el botón sirve solo con al menos un registro elegido; con `one`, con exactamente uno.
Mientras corre, el botón muestra su avance y un Cancelar; al terminar muestra un momento lo que la acción devolvió, o el
error por su nombre (`RangeError: …`).

## 5. Desde una vista propia

`useFunction()` da `runAndWait(id, { input })`: corre la acción, espera y devuelve su resultado, y lanza
`FunctionRunError` (con `errorName` o `reason`) si el código falló o la corrida se interrumpió, o el error del motor si
se negó a empezar (`functionRule(error)` da su regla). Ve `own-view-action.md`.

## Más

- `function-ctx.md` — todo lo que trae `ctx`, todo `asks`, las llamadas negadas y los límites de una corrida.
- `function-http.md` — llamar a un servicio de internet, con llaves que el código nunca ve.
- `function-schedule.md` — correrla cada tantos minutos, horas o días (`triggers.every`).
- `function-on-save.md` — correrla cuando un registro se crea, se edita o se borra (`triggers.on`).
- `function-entries.md` — correrla cuando alguien entra o se le niega la entrada (`triggers.entries`); `ctx.notify`.
- `function-entries-recipe.md` — avisar al dueño de una entrada desde un dispositivo nuevo, internet o fuera de horario.
- `function-test.md` — probarla sin motor.
- `function-libraries.md` — librerías y varios archivos (`index.js`).
- `function-python.md` — empacar un programa de Python con bibliotecas o un modelo.
