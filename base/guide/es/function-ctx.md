# Lo que puede usar el código de una acción

Todo lo que trae `ctx`, la lista completa de lo que pide una acción (`asks`) y los límites de una corrida. Pertenece a
`function.md`, que muestra cómo escribir una acción con código.

El código es `app/functions/<nombre>/main.js`: un solo módulo con una `async function (ctx)` por omisión, que el motor
corre en un proceso aparte, sin acceso propio a nada. Todo lo que lee y escribe pasa por `ctx`, con los permisos de
quien la corre, recortados a lo que la acción lista en `asks`; el dueño aprueba exactamente eso.

## Lo que trae `ctx`

Lo que trae `ctx` por ahora (no existe nada más todavía; no uses otra cosa):

| `ctx` | Qué es |
|---|---|
| `ctx.input` | La entrada que dio quien llama, ya comprobada contra `input` |
| `ctx.selection` | Desde un botón de lista: `{ screen, records }`. En `records` solo llegan los registros que la persona ve, cada uno con su `id` y sus campos por nombre (`order.status`); un registro elegido que la persona ya no ve no llega |
| `ctx.event` | Cuando la corrió un cambio guardado (`triggers.on`): `{ type: 'change', link, by, function, changes }`, lo que se guardó (`function-on-save.md`); cuando la corrió una entrada (`triggers.entries`): `{ type, at, person, name, group, device, route, phone, outside_hours, rule }` (`function-entries.md`); `null` si no |
| `ctx.query(id, params)` | Corre una consulta de `asks.queries` |
| `ctx.records.create(screen, values)` | Crea un registro; `ctx.records.update(screen, id, values)` y `ctx.records.remove(screen, id)` cambian y borran uno. La pantalla y la acción van en `asks.writes` |
| `ctx.read(path)` | Lee un archivo de texto de `app/` que está en `asks.files` (una ruta relativa a `app/`) |
| `ctx.http(url, options)` | Llama a un `host:puerto` de `asks.hosts` y contesta `{ status, headers, body }` (`function-http.md`) |
| `ctx.secret(name)` | Un texto que representa una llave de `asks.secrets`, para ponerlo en una llamada `ctx.http` a la dirección de esa llave (`function-http.md`) |
| `ctx.run(atom, input)` | Llama un paso de IA de `asks.calls` (`'ai-step:app.<paso>'`) y contesta lo que el paso contestó (`ai-step.md`) |
| `ctx.notify(screen, record, { to, text })` | Manda un aviso manual sobre un registro; solo con `asks.notify` (`function-entries.md`) |
| `ctx.log(...values)` | Escribe una línea en la bitácora de la corrida (se guardan las primeras 100 y las últimas 99) |
| `ctx.progress(value)` | Dice a la persona cuánto va; se guarda el último valor |
| `ctx.cancelled()` | `true` cuando alguien canceló o el tiempo casi se acaba: para pronto. Desde ahí la corrida termina `interrupted` y el valor que devuelva no se guarda; lo que ya guardó, su bitácora y su avance sí |
| `ctx.sleep(ms)` | Espera; despierta antes si a la corrida se le dice que pare |

Cada llamada al motor puede negarse (una tabla, un campo o una fila que quien llama no puede usar): la llamada lanza un
error con el mensaje del motor y, si el código no lo atrapa, la corrida falla con ese nombre. No lo escondas.

## Lo que pide

`asks` es la lista completa de lo que la acción puede tocar: `queries` (ids), `writes` (pantallas y acciones:
`create`, `edit`, `delete`), `files` (rutas en `app/`), `hosts` (los `host:puerto` a los que llama), `secrets` (llaves,
cada una para un host; `function-http.md`), `calls` (los pasos de IA que llama, como `ai-step:app.<paso>`; nunca otra
acción) y `notify` (`true` para mandar avisos con `ctx.notify`; `function-entries.md`). Deja fuera lo que no necesita.

El dueño aprueba exactamente esta lista, y cualquier cambio en ella vuelve a esperar aprobación (`function.md`).

## Límites

60 segundos por omisión y 120 como máximo (600 y 3600 si es programada); una corrida de una acción a la vez (las demás
esperan su turno); entrada de hasta 64 KiB. Una corrida que se pasa de su tiempo se detiene.
