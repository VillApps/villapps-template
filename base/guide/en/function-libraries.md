# Libraries and several files in an action

To run a library that requires Node, use an approved program with `ctx.program`. See `function-ctx.md`.

How an action with code uses a library or is split in several files (`index.js`), and which libraries work. It belongs
to `function.md`.

When the action needs a library (dates, decimals, a spreadsheet, a validator) or is long enough to split in files,
write `app/functions/<name>/index.js` instead of `main.js`. It is the source of the action: the same default
`async function (ctx)`, and it may `import` other files of `app/` and libraries installed with
`npm install <library> -w app` (in `app/package.json`; never in the root `package.json` nor in `base/`).

- **The base makes `main.js`.** It joins `index.js`, its files and its libraries into the single `main.js` the engine
  runs. `npm run dev` remakes it on every save; `npm run check` and `npm run build` remake any one that is stale or
  missing and say which (`check` fails if one cannot be made).
- **`main.js` is generated.** It starts with a mark line and goes into git with the rest, but never edit it by hand:
  edit `index.js`. A hand-written `main.js` (no `index.js`) keeps working and is never touched. An action with both
  `index.js` and a hand-written `main.js` is refused until one of them is deleted.
- **The owner approves `main.js`, exactly as before** (`function.md`). Any change to `index.js`, to a file it imports or to
  the code of a library (a new version that changes what goes in) changes `main.js`, so it sends the action back to
  waiting for approval: tell the person. A new version whose code is the same changes nothing and asks for nothing.
- **Limits.** `main.js` is up to 1 MiB (change it in `limits.md`); the base makes it smaller (minified) only when it does not fit, and if even
  then it does not, the message says the size. The modules of Node (`fs`, `net`, `http`, `stream`, `util`…) are refused
  when joining, with a message that names the library that asked for them. The interpreter that runs the code has no
  `Intl`, `Buffer`, `console` (use `ctx.log`), random numbers (`crypto`) nor `Function` or `eval`: a library that needs
  them joins well and fails when it runs, and `check` warns. The warning also shows when only a part the action does
  not use needs them (`decimal.js` names `crypto` for its random numbers, and its sums work): it says *may* fail, so
  run the action once in the app. To call a service use `ctx.http` (`function-http.md`), not an HTTP library.
- **Libraries measured**, one operation each, once; it is not a guarantee of the whole library, so after approving run
  the action once in the app.
  - Work: `date-fns`, `dayjs`, `decimal.js`, `big.js`, `zod`, `xlsx`, `fast-xml-parser`, `yaml`, `marked`, `mustache`,
    `crypto-js`, `qrcode-generator`, `pdf-lib`, `validator`, `jsonata`, `lodash-es`, `uuid` (only v5: v4 and v7 need
    random numbers).
  - Do not work: `luxon` (`Intl`), `lodash` in its CommonJS package (`Function`; use `lodash-es`), `nanoid` and
    `csv-parse` (`Buffer`), `ajv` (`console` and `Function`), `papaparse`, `handlebars` and `axios` (modules of Node).

An example: "add up the selected orders with exact decimals". The action has a button, like `app.charge_orders` in `function.md`, and
its source is split in two files.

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

(The screen of the orders would need an `amount` field; the one in `function.md` is only the shape.) After `npm run
check`, `app/functions/total_orders/main.js` is there: commit it with the rest. The tests of `function-test.md` do not run the
code, so approve the action and run it once in the app.
