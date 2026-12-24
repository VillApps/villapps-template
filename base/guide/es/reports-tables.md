# Indicadores, tablas y vistas agrupadas

Las opciones de una cifra, de una tabla de filas y de una vista agrupada con subtotales; parte de `reports.md`.

Un reporte es una pantalla con `"view": "custom"` y, a su lado, un `report.ts` que exporta `defineReport({ … })` de
`@villapps/base`; cada pieza lee un átomo de consulta que resume en su propio SQL (`reports.md`).

## Indicadores

| Opción | Qué hace |
|---|---|
| `query`, `params` | La consulta y sus parámetros por nombre. |
| `label` | El nombre de la cifra. |
| `column`, `aggregate` | La columna y cómo se resume: `sum`, `avg`, `max`, `min` o `count` (cuenta los valores presentes). |
| `filter` | Solo las filas con `{ column, equals }`, `greater_than` o `less_than`. |
| `format` | `number` (por omisión), `integer`, `percent` (el valor ya viene en %) o `currency`. |
| `tone` | `normal`, `good` o `alert`: el color de la tarjeta. |
| `note` | Una línea corta bajo la cifra. |

Sin valores, una `sum` es 0 y `avg`, `max` o `min` dicen «Sin valor». Un valor presente que no es número hace que la
cifra diga «No es un número»: nunca se salta. `max` y `min` de una columna de fecha dan la fecha.

## Tablas y vistas agrupadas

`tables` enseña filas de una consulta: `columns` (nombres, o `{ column, label, format, align, wrap }`, con `format` como
en los indicadores, `date` o `datetime`), `order` (cualquier columna, `-` delante de mayor a menor), `limit` (20 filas
por omisión, hasta `report_max_rows`, 5000 por omisión; debajo se dice cuántas hay), `highlight` (reglas con `column`; `row: true` tiñe la fila) y
`note`, un renglón al pie.

`grouped` junta filas en niveles que se abren y cierran, con subtotales en cada uno y el total general: `group_by` (1 a
5 columnas), `granularity` por columna de fecha, `open_levels` (niveles abiertos al empezar, 1 por omisión), `columns`
(como las de una tabla, más `aggregate` para resumirla, `band` y `visible`), `bands` (`{ name, label, color }`, sobre la
cabecera), `order` (una columna con agregado o una de `group_by`), `limit` (filas de detalle: 1000 por omisión, hasta
`report_max_rows`; los subtotales son siempre de todas), `detail: false` y `highlight`. Cada cabecera ordena con un clic. Un subtotal
suma lo que llegó de la consulta: sus topes son los que declara la app (`limits.md`); si llegó cortada, lo dice.
