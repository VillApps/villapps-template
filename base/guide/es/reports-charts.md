# Las gráficas de un reporte

Qué pide cada uno de los 21 tipos de gráfica y las opciones de una gráfica y de todo el reporte; parte de `reports.md`.

Un reporte es una pantalla con `"view": "custom"` y, a su lado, un `report.ts` que exporta `defineReport({ … })` de
`@villapps/base`; cada pieza lee un átomo de consulta que resume en su propio SQL (`reports.md`).

## Tipos

Toda gráfica lleva `query` (y `params`), `type` y `title`; casi todas, `x` (la columna por la que agrupa) y `series`
(1 a 8): `{ y, aggregate, name, color, format }`, con `aggregate` como en los indicadores (por omisión `sum`) y `color`
uno de `teal`, `sage`, `amber` o `terracotta` (sin él, la paleta da uno por serie).

| `type` | Pide | Notas |
|---|---|---|
| `bar`, `horizontal_bar` | `x` + series | `stack: true` apila; `stack: 'percent'` apila al 100 % |
| `line`, `area` | `x` + series | `area` también admite `stack` |
| `pie`, `donut`, `funnel` | `x` + UNA serie | de mayor a menor |
| `combo` | `x` + series con `shape` (`bar`/`line`) y `axis` (`left`/`right`) | dos ejes |
| `scatter` | `x` numérica + series sin `aggregate` | un punto por fila |
| `radar` | `x` + series | un eje por valor de `x` |
| `gauge` | `min` + `max` + UNA serie; sin `x` | un solo valor |
| `heatmap` | `x` + `y2` + UNA serie | una celda por par |
| `waterfall` | `x` + `steps` + UNA serie (`sum`/`count`) | `steps`: valores de `x` y `{ total: "<etiqueta>" }` |
| `pareto` | `x` + UNA serie (`sum`/`count`) | de mayor a menor + % acumulado; `limit` = las N mayores + Otros; `mark` (1 a 99) |
| `goal` | `x` + `goal: { column, aggregate }` + UNA serie | avance contra la meta; `bands` (una o dos, en % de la meta) |
| `histogram` | UNA serie sin `aggregate`; sin `x` | `bins` (2 a 100) o `width`; sin ellos, automáticos |
| `box` | UNA serie sin `aggregate`; `x` opcional | mediana, cuartiles, bigotes a 1,5 × RIC y atípicos; hasta 50 cajas |
| `gantt` | `x` + `from` + `to` (fechas); sin `series` | `lane` y `category` opcionales; `colors: [{ value, color }]` |
| `treemap` | `x` + `levels` (1 o 2) + UNA serie (`sum`/`count`) | un clic baja de nivel |
| `sankey` | `source` + `target` + UNA serie (`sum`/`count`); sin `x` | el mismo nombre en los dos lados es el mismo nodo |
| `calendar` | `x` (una fecha) + UNA serie (`sum`/`count`/`avg`) | un valor por día; `period`: `2026`, `"2026-03"`, `"2026-Q3"` o dos fechas |

## Opciones

Otras opciones: `granularity` (`hour`, `day` o `month`) agrupa una columna de fecha sin tocar el SQL (bar,
horizontal_bar, line, area, combo, pareto, pie, donut), en la zona horaria de quien mira (una `date` queda como se
guardó); `order` nombra una columna (`x` o la `y` de una serie, con `-` delante de mayor a menor); `limit` topa las
categorías (1000 por omisión, hasta `report_max_rows` de `limits.md`; sankey, 100 por omisión; box, hasta 50); `detail: false` apaga el clic que
lista las filas detrás de una marca (hasta 500; gauge y radar no lo tienen). El calendario empieza la semana en el día
que usa el idioma de la persona.

`highlight` (bar, horizontal_bar, line, area, combo) **resalta** las categorías que cumplen una regla:
`{ equals }` mira el valor de `x`; con `column` (la `y` de una serie) también valen `greater_than` y `less_than`. `tone`
es `bad` (por omisión), `warn` o `good`, y `note` un texto corto junto al valor. La primera regla que se cumple gana.

Para leerlas mejor, `bar`, `horizontal_bar`, `line`, `area`, `combo`, `waterfall`, `pareto`, `goal` y `scatter` tienen
**zoom** (arrastrar sobre el dibujo, Ctrl o ⌘ con la rueda, o sus botones), y la **leyenda** de las de varias series o
rebanadas apaga y enciende cada una (no al 100 % ni en gantt). No hay que declarar nada.

## Nombres y retícula

En el reporte: `labels` da el nombre que se ve de cada columna, `currency` el código ISO 4217 del formato `currency`
(sin él, los montos van con dos decimales y sin símbolo) y `layout` las filas de la retícula, cada una con 1 a 3 índices
de `charts` (por omisión, una gráfica ocupa todo el ancho; varias van de dos en dos).

`values` da el nombre que se ve de cada valor guardado, por columna: `{ risk: { high: { en: 'High', es: 'Alto' } } }`,
para una opción que se guarda como código. Las gráficas (ejes, leyendas, textos emergentes y notas), las tablas, las
vistas agrupadas, el detalle de un clic y las opciones de un filtro `choice` leídas de una consulta escriben ese nombre,
en el idioma de la persona; un valor que no nombra, y una fecha agrupada con `granularity`, se ven tal cual. El valor se
compara como texto (`1`, `true`). Solo cambia lo escrito: `highlight`, el `filter` de un indicador, `steps`, `colors`,
lo que manda un filtro y el orden de categorías y grupos siguen usando el valor guardado, igual que los archivos de
datos que se exportan (el PDF, la impresión y la imagen de una gráfica sí llevan el nombre).
