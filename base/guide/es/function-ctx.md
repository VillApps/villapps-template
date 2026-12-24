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
| `ctx.records.batch(operations)` | Guarda un lote con las operaciones de la API de registros. Una operación denegada o inválida revierte el lote entero |
| `ctx.files.open({ screen, field, name, size, id?, values? })` | Abre un adjunto para crear un registro o actualizar el de `id`. Indica el tamaño total en bytes |
| `ctx.files.part(base64)` | Envía en orden una parte de 1 MiB, salvo la última, en base64 |
| `ctx.files.close()` | Comprueba y guarda el archivo y el registro. Devuelve `record` y `sha256` |
| `ctx.files.attach({ file, screen, field, name?, id?, values? })` | Adjunta un archivo que un programa dejó en su carpeta de salida. Devuelve `record` y `sha256` |
| `ctx.program(name, input)` | Ejecuta un programa aislado de `asks.programs` con entrada y salida JSON |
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
acción), `programs` (los programas externos y sus dependencias) y `notify` (`true` para mandar avisos con `ctx.notify`; `function-entries.md`). Deja fuera lo que no necesita.

El dueño aprueba exactamente esta lista, y cualquier cambio en ella vuelve a esperar aprobación (`function.md`).

## Recursos de la app

Sin perfil, las acciones manuales disponen de 60 segundos por omisión y hasta 120. Las programadas disponen de 600 y hasta 3600, respectivamente. Al vencer el plazo, el motor detiene la ejecución. Cada acción admite una ejecución simultánea y una entrada de hasta 64 KiB. La concurrencia de la app se reparte entre acciones distintas.

El usuario y su IA pueden declarar los límites en `app/limits.json` según `base/schemas/limits.schema.json` (todas las claves, en `limits.md`). Ahí hay un ejemplo.

El motor aplica el menor valor entre cada solicitud y el presupuesto del equipo. Consulta `limits` en los detalles de la app para ver los valores pedidos, efectivos, errores y motivos. Si omites un campo se conserva el comportamiento anterior. Un cambio inválido mantiene el último perfil válido en uso. El plazo explícito de una acción puede ser menor. Revisa `truncated` en cada resultado antes de calcular totales.

Solo quien administra los recursos del equipo modifica `data/limits.json` en la carpeta del motor. Ahí se ajustan los máximos con los mismos nombres. Para usar solo el botón en desarrollo, configura allí `{"schedules":{"mi_app":false}}` con el identificador de tu app. En el equipo de producción usa `true`. El horario requiere una acción aprobada con `every`.

## Programas y archivos

Si la acción declara programas, reserva un turno de la app y dos procesos del equipo. El intérprete de JavaScript y el programa aislado comparten el presupuesto de memoria. El equipo necesita una concurrencia de al menos dos.

Conserva el código de la acción en JavaScript. Para usar una biblioteca de Node fuera de ese intérprete, declara un paquete en `asks.programs` dentro de `function.json`. Para una entrada llamada `ventas`, coloca los archivos en `app/programs/ventas/` y llama a `await ctx.program('ventas', ctx.input)`.

Declara `runtime` (`node`, `python` o `native`), `executable` (ruta relativa dentro del paquete) y `files` (cada ruta relativa con su SHA-256 en hexadecimal minúsculo). Incluye el ejecutable, las dependencias y, según corresponda, `main.js` o `main.py`. El dueño aprueba la versión exacta. Cambiarla requiere otra aprobación. El programa lee JSON por entrada estándar y devuelve un valor JSON por salida estándar, hasta `action_output_max_bytes`. Las últimas líneas que escriba en la salida de errores quedan en la bitácora de la corrida, y una falla trae `exit_code` o `signal` en `details`. Esta versión solo admite programas externos en macOS con aislamiento disponible. Los datos de la app van por `ctx`. Con `network: true` sale a las direcciones de `asks.hosts`; eso y Python con bibliotecas: `function-python.md`.

Para generar archivos pide permiso sobre la pantalla en `asks.writes` y usa el formato admitido por el campo. Espera cada llamada antes de enviar la siguiente. Solo se publica el archivo al cerrar con éxito. Un lote y el cierre de un archivo son transacciones separadas.

Un programa también puede escribir archivos (un Excel, un PDF) en su carpeta privada `VILLAPPS_OUTPUT`, y solo ahí. Adjúntalos con `ctx.files.attach` antes de que termine la acción, con los permisos y límites de `ctx.files`. Ejemplo: `function-python.md`.
