# Los topes de la app

Cuánto lee, guarda y tarda la app lo decide la app: lo declara en `app/limits.json` y tú puedes cambiarlo cuando a la
persona le haga falta. Lo que no declaras conserva su valor de siempre.

```json file=app/limits.json
{
  "query_timeout_ms": 210000,
  "query_max_rows": 50000,
  "query_max_bytes": 33554432,
  "batch_max_operations": 500,
  "action_timeout_seconds": 1800,
  "scheduled_timeout_seconds": 3600,
  "memory_mib": 128,
  "file_max_bytes": 4294967296,
  "read_file_max_bytes": 12582912,
  "concurrency": 2
}
```

Este permite consultas de más de 10 000 filas y archivos de 4 GiB. Se guarda y vale en la siguiente lectura o corrida,
sin reiniciar ni volver a aprobar las acciones. Sube solo lo que la tarea pide: más filas o más memoria tardan más y
las paga esa computadora.

## Qué se puede declarar

Los tamaños van en bytes, como número entero (1 MiB es 1048576). Ninguna clave es obligatoria.

| Clave | Sin declararla | Qué mide |
|---|---|---|
| `query_max_rows` | 10 000 | filas de una consulta |
| `query_max_bytes` | 8 MiB | tamaño del resultado de una consulta |
| `query_timeout_ms` | 5000 | milisegundos de una consulta |
| `read_max_queries` | 32 | consultas en una sola lectura |
| `list_max_limit` | 500 | registros por página de una lista |
| `filter_max_conditions` | 50 | condiciones de un filtro |
| `print_max_records` | 500 | registros que se imprimen juntos |
| `report_max_rows` | 5000 | filas o categorías que enseña una pieza de un reporte (su `limit`) |
| `export_max_bytes` | 64 MiB | tamaño del archivo que se exporta |
| `export_max_columns` | 200 | columnas que se piden al exportar una lista |
| `export_timeout_seconds` | 60 | segundos para leer lo que se exporta, y otros tantos para terminar el archivo |
| `batch_max_operations` | 100 | operaciones de un lote |
| `batch_max_bytes` | 4 MiB | tamaño de un lote que manda la página |
| `load_max_rows` | 200 000 | filas de una carga, después de la limpieza |
| `load_max_columns` | 30 | columnas que una carga nombra |
| `load_max_bytes` | 256 MiB | tamaño del archivo de una carga |
| `file_max_bytes` | 2047 MiB | tamaño de un archivo adjunto (un campo `file` sin declararlo: 10 MiB) |
| `pending_uploads_per_person` | 50 | archivos subidos sin guardar, por persona |
| `pending_upload_hours` | 24 | horas que se guardan esos archivos |
| `action_timeout_seconds` | 120 | segundos de una acción que alguien empieza (sin declararlo toma 60) |
| `scheduled_timeout_seconds` | 3600 | segundos de una acción con horario (sin declararlo toma 600) |
| `memory_mib` | 64 | memoria de cada corrida, con su programa externo |
| `concurrency` | 4 | corridas de la app a la vez |
| `action_concurrency` | 1 | corridas de una misma acción a la vez |
| `action_max_queued` | 100 | corridas en espera por acción |
| `action_kept_runs` | 200 | corridas que se guardan por acción |
| `action_log_max_lines` | 199 | renglones de bitácora de una corrida |
| `action_input_max_bytes` | 64 KiB | tamaño de la entrada de una acción |
| `action_output_max_bytes` | 1 MiB | tamaño del resultado de una acción |
| `action_max_records` | 1000 | registros elegidos para una corrida |
| `action_message_max_bytes` | 16 MiB | lo que una acción manda al motor de una vez (un lote suyo) |
| `change_max_records` | 2000 | registros de un guardado que recibe una acción en `ctx.event`; con más, solo la cuenta |
| `change_max_bytes` | 4 MiB | tamaño de esos registros |
| `read_file_max_bytes` | 10 MiB | archivo que una acción lee entero |
| `http_response_max_bytes` | 10 MiB | respuesta de `ctx.http` |
| `definition_max_bytes` | 1 MiB | cada archivo de definición: `function.json`, `main.js`, un `.sql` |

El máximo de cada una es el de la técnica que hay debajo (`base/schemas/limits.schema.json`), no una decisión sobre tu app.

## Ver el valor que aplica

- `limits` en los detalles de la app: la operación `getAppDetails` de la herramienta `operate`. Trae lo pedido
  (`requested`), lo que aplica (`effective`), lo que bajó el equipo (`limited_by`) y los errores del archivo.
- Un archivo mal escrito no se aplica: sigue el último válido, y `npm run check` y los avisos de la app dicen qué campo
  corregir.
- Un resultado cortado lo dice (`truncated`): no saques totales de él.

## Quién sube la parte del equipo

Cada computadora tiene su propio máximo por clave. Si es menor que lo que pide la app, aplica ese y la app lo avisa
(`limited_by_machine`) con lo pedido, lo que aplica, la clave y la ruta completa del archivo que lo cambia. Ese archivo,
`data/limits.json`, es de esa computadora, usa los mismos nombres y no viaja con la app. Dile a la persona qué clave
subir, a cuánto y en qué archivo: ahí sube para todas las apps de esa computadora, y tarda hasta 30 segundos en
aplicarse. Desde otra computadora el aviso no da la ruta. Sin ese archivo, una corrida puede pedir hasta la mitad
de la memoria de la computadora, y cada respuesta, lote o mensaje que el motor guarda entero en memoria, hasta una
dieciseisava parte.

Las llaves, las sesiones, los permisos y la aprobación de las acciones no son topes: no se abren aquí.
