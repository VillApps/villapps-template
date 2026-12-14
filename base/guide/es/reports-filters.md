# Los filtros de un reporte

La barra de controles que acota todas las piezas de un reporte; parte de `reports.md`.

Un reporte es una pantalla con `"view": "custom"` y, a su lado, un `report.ts` que exporta `defineReport({ … })` de
`@villapps/base`; cada pieza lee un átomo de consulta que resume en su propio SQL (`reports.md`).

`filters` es una barra sobre todo el reporte. Cada control llena **un parámetro que las consultas declaran**: la base lo
manda a cada pieza cuya consulta lo tiene y, en las que no, dice que ese filtro no las acota. Un control vacío no manda
nada, así que el SQL lo hace opcional (`$1::date is null or …`). Un parámetro que ninguna consulta del reporte declara
se dice en el reporte.

| `type` | Opciones | Notas |
|---|---|---|
| `period` | `from`, `to` (parámetros; puede ir uno solo), `presets`, `time`, `default` | Los dos días van incluidos. Sin `presets` se ofrecen los doce periodos por nombre (`today`, `yesterday`, `last_7_days`, `last_30_days`, `this_week`, `last_week`, `this_month`, `last_month`, `this_quarter`, `last_quarter`, `this_year`, `last_year`); `[]` deja solo las fechas. En un parámetro `datetime` va del inicio del primer día al último instante del último, en la zona de quien mira. |
| `choice` | `param` + `choices` o `options: { query, column, label }`, `default` | Uno de una lista declarada, o de las filas de una consulta. |
| `text`, `number`, `date` | `param`, `default` | Lo escrito se aplica al dejar de escribir o con Enter. `text` llega tal cual. |
| `boolean` | `param`, `default` | Sí, no o todos. |
