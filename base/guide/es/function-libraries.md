# Librerías y varios archivos en una acción

Para ejecutar una biblioteca que requiere Node, usa un programa autorizado con `ctx.program`. Consulta `function-ctx.md`.

Cómo una acción con código usa una librería o se parte en varios archivos (`index.js`), y qué librerías funcionan.
Pertenece a `function.md`.

Cuando la acción necesita una librería (fechas, decimales, una hoja de cálculo, un validador) o es tan larga que
conviene partirla en archivos, escribe `app/functions/<name>/index.js` en lugar de `main.js`. Es la fuente de la
acción: la misma `async function (ctx)` por omisión, y puede hacer `import` de otros archivos de `app/` y de librerías
instaladas con `npm install <librería> -w app` (en `app/package.json`; nunca en el `package.json` de la raíz ni en
`base/`).

- **La base hace `main.js`.** Une `index.js`, sus archivos y sus librerías en el único `main.js` que corre el motor.
  `npm run dev` lo rehace en cada guardado; `npm run check` y `npm run build` rehacen el que esté desfasado o falte y
  dicen cuál (`check` falla si alguno no se puede hacer).
- **`main.js` es generado.** Empieza con una línea de marca y entra a git con lo demás, pero nunca lo edites a mano:
  edita `index.js`. Un `main.js` escrito a mano (sin `index.js`) sigue funcionando y no se toca. Una acción con
  `index.js` y un `main.js` escrito a mano se rechaza hasta que borres uno de los dos.
- **El dueño aprueba `main.js`, igual que antes** (`function.md`). Cualquier cambio en `index.js`, en un archivo que
  importa o en el código de una librería (una versión nueva que cambia lo que entra) cambia `main.js` y por eso
  devuelve la acción a esperar aprobación: díselo a la persona. Una versión nueva con el mismo código no cambia nada ni
  pide nada.
- **Límites.** `main.js` mide hasta 1 MiB (se cambia en `limits.md`); la base lo achica (minificado) solo cuando no cabe, y si ni así cabe, el
  mensaje dice el tamaño. Los módulos de Node (`fs`, `net`, `http`, `stream`, `util`…) se rechazan al unir, con un
  mensaje que nombra la librería que los pidió. El intérprete que corre el código no tiene `Intl`, `Buffer`, `console`
  (usa `ctx.log`), números al azar (`crypto`) ni `Function` o `eval`: una librería que los necesita se une bien y
  falla al correr, y `check` avisa. El aviso sale también cuando solo los necesita una parte que la acción no usa
  (`decimal.js` nombra `crypto` para sus números al azar, y sus sumas funcionan): dice que *puede* fallar, así que
  corre la acción una vez en la app. Para llamar a un servicio usa `ctx.http` (`function-http.md`), no una librería de HTTP.
- **Librerías medidas**, una operación cada una, una vez; no es garantía de toda la librería, así que tras la
  aprobación corre la acción una vez en la app.
  - Funcionan: `date-fns`, `dayjs`, `decimal.js`, `big.js`, `zod`, `xlsx`, `fast-xml-parser`, `yaml`, `marked`,
    `mustache`, `crypto-js`, `qrcode-generator`, `pdf-lib`, `validator`, `jsonata`, `lodash-es`, `uuid` (solo v5: v4 y
    v7 necesitan números al azar).
  - No funcionan: `luxon` (`Intl`), `lodash` en su paquete CommonJS (`Function`; usa `lodash-es`), `nanoid` y
    `csv-parse` (`Buffer`), `ajv` (`console` y `Function`), `papaparse`, `handlebars` y `axios` (módulos de Node).

Un ejemplo: «suma los pedidos elegidos con decimales exactos». La acción tiene un botón, como `app.charge_orders` en `function.md`, y su
fuente está partida en dos archivos.

```sh
npm install decimal.js -w app
```

```json file=app/functions/total_orders/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.total_orders",
  "title": { "en": "Total of the orders", "es": "Total de los pedidos" },
  "description": { "en": "Adds up the amount of the chosen orders.", "es": "Suma el monto de los pedidos elegidos." },
  "triggers": {
    "buttons": [
      { "screen": "app.orders", "label": { "en": "Total", "es": "Total" }, "selection": "many" }
    ]
  }
}
```

```js file=app/functions/total_orders/money.js
import Decimal from 'decimal.js'

export function sum(amounts) {
  return amounts.reduce((total, amount) => total.plus(new Decimal(amount)), new Decimal(0)).toFixed(2)
}
```

```js file=app/functions/total_orders/index.js
import { sum } from './money.js'

export default async function (ctx) {
  const total = sum(ctx.selection.records.map((order) => String(order.amount ?? 0)))
  ctx.log('total', total)
  return { total }
}
```

(La pantalla de pedidos necesitaría un campo `amount`; la de `function.md` es solo la forma.) Tras `npm run check`
existe `app/functions/total_orders/main.js`: súbelo a git con lo demás. Las pruebas de `function-test.md` no corren el
código, así que aprueba la acción y córrela una vez en la app.
