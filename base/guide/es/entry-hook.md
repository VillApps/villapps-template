# Un aviso de otro servicio

Una entrada que recibe un aviso firmado (un webhook) de otro servicio, como un procesador de pagos; parte de `entry.md`.

Una entrada es un archivo `app/entries/<nombre>.json` (un átomo `entry`) que dice a qué pantalla de captura escribe y
qué campos acepta; una persona crea una liga de ella, y quien tiene la liga escribe esos campos y no lee nada
(`entry.md`).

Un procesador de pagos manda un mensaje JSON a una dirección (un webhook) y lo firma con un secreto.

```json file=app/screens/payments/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.payments",
  "title": { "en": "Payments", "es": "Cobros" },
  "table": "payments",
  "fields": [
    { "name": "payment", "label": { "en": "Payment id", "es": "Id del cobro" }, "type": "text", "required": true, "max": 120 },
    { "name": "event", "label": { "en": "What happened", "es": "Qué pasó" }, "type": "text", "required": true, "max": 120 },
    { "name": "amount", "label": { "en": "Amount", "es": "Importe" }, "type": "decimal", "decimals": 2 },
    { "name": "currency", "label": { "en": "Currency", "es": "Moneda" }, "type": "text", "max": 10 },
    { "name": "paid_at", "label": { "en": "Paid at", "es": "Pagado" }, "type": "datetime" }
  ],
  "list": { "columns": ["paid_at", "payment", "event", "amount", "currency"], "order": { "column": "id", "dir": "desc" } }
}
```

```json file=app/entries/payment_notice.json
{
  "$schema": "../../base/schemas/entry.schema.json",
  "kind": "entry",
  "id": "app.payment_notice",
  "title": { "en": "Payment notices", "es": "Avisos de cobro" },
  "description": { "en": "The payment processor tells each payment.", "es": "El procesador de pagos avisa cada cobro." },
  "mode": "hook",
  "screen": "app.payments",
  "values": {
    "payment": "/data/id",
    "event": "/type",
    "amount": "/data/amount",
    "currency": "/data/currency",
    "paid_at": "/data/paid_at"
  },
  "signature": { "scheme": "hmac-sha256", "header": "x-signature", "encoding": "hex", "prefix": "sha256=" }
}
```

- `values` dice, para cada campo, dónde está su valor en el mensaje (un JSON Pointer). Lo que no está deja el campo sin
  valor; si es obligatorio, el aviso se rechaza. Un texto también acepta un número, un número también acepta un texto
  numérico, una fecha toma los primeros diez caracteres de una hora, y una fecha con hora acepta los segundos enteros
  desde 1970.
- El importe se escribe como llega: si el servicio lo manda en la unidad más chica (centavos), declara un campo
  `integer` y muéstralo dividido en tu vista.
- `signature` dice cómo firma el servicio: `hmac-sha256`, con el `header`, su `encoding` (`hex` o `base64`) y el
  `prefix` que va antes de la firma si lo hay; o `{ "scheme": "stripe" }` para la cabecera propia de ese servicio. Lee
  la documentación del servicio: un aviso cuya firma no cuadra no escribe nada.
- Un `hook` solo crea, sus ligas viven 365 días y no llevan `uses` (cualquiera los gastaría con mensajes sin firma), y el
  mismo mensaje enviado dos veces por la misma liga se escribe una vez.
- **La liga la crea y el secreto lo escribe el dueño**, los dos en la pantalla **Entradas** del motor: primero la liga,
  cuya dirección se le da al servicio, y luego el secreto que el servicio devuelve. Nunca pidas ese secreto en el chat
  ni lo escribas en un archivo. Mientras no esté, los avisos esperan, y al día se rechazan (`no_secret`).
- El servicio recibe «recibido» en cuanto el aviso queda guardado, antes de que el motor lo revise: esa respuesta no
  quiere decir que se escribió.
