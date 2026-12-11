# Un reporte: filtros, indicadores, gráficas, tablas y vistas agrupadas

«Muéstrame cuántas tareas hay abiertas y una gráfica de las tareas por estado y por riesgo.» Un reporte es una pantalla
que la base pinta a partir de una declaración: **indicadores** (una cifra que resume una columna) y **gráficas**
(21 tipos), cada uno sobre un **átomo de consulta**. No escribes código de dibujo: tres archivos, y la base encuentra el
reporte por estar ahí.

## 1. La consulta

El reporte lee solo con consultas, que el motor corre con los permisos de la IA (`own-view.md`, paso 1).
**Resume en el SQL.** Una consulta devuelve como mucho 10,000 filas (y 8 MB); más allá su resultado llega cortado, y cada
indicador y gráfica sobre ella lo dice en lugar de enseñar una cifra sacada de parte de las filas. Por eso una consulta
de reporte agrupa en su propio SQL (`group by`, con parámetros para acotarla) y devuelve una fila por categoría que
pinta; el reporte vuelve a sumar esas filas, así que una `sum` de conteos es el conteo. Un promedio sobre filas
resumidas no es el promedio de las filas: calcúlalo en el SQL. `scatter`, `histogram` y `box` pintan una fila por
observación: su consulta devuelve solo las columnas que piden y debe quedar bajo el tope.

```json file=app/queries/task_report.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.task_report",
  "title": { "en": "Tasks for the report", "es": "Tareas para el reporte" },
  "description": { "en": "Tasks counted by status and risk: one row per pair.", "es": "Las tareas contadas por estado y riesgo: una fila por par." },
  "sql": "select status, coalesce(risk, '') as risk, count(*) as tasks from tasks where ($1::date is null or created_at >= $1) and ($2::date is null or created_at < $2::date + 1) and ($3::text is null or risk = $3) group by status, coalesce(risk, '')",
  "params": [
    {
      "name": "since",
      "type": "date",
      "description": { "en": "Only tasks created since this day; without it, every task.", "es": "Solo las tareas creadas desde este día; sin él, todas." }
    },
    {
      "name": "until",
      "type": "date",
      "description": { "en": "Only tasks created up to this day.", "es": "Solo las tareas creadas hasta este día." }
    },
    {
      "name": "risk",
      "type": "text",
      "description": { "en": "Only tasks with this risk.", "es": "Solo las tareas con este riesgo." }
    }
  ]
}
```

## 2. La pantalla y su reporte

Una pantalla con `"view": "custom"` y, a su lado, un `report.ts` en lugar de un `View.tsx`:

```json file=app/screens/task_report/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.task_report",
  "title": { "en": "Task report", "es": "Reporte de tareas" },
  "description": { "en": "Open tasks at a glance.", "es": "Las tareas abiertas de un vistazo." },
  "view": "custom",
  "exports": ["app.task_report"]
}
```

```ts file=app/screens/task_report/report.ts
import { defineReport } from '@villapps/base'

const tasks = { query: 'app.task_report' }

export default defineReport({
  labels: { status: { en: 'Status', es: 'Estado' }, risk: { en: 'Risk', es: 'Riesgo' }, tasks: { en: 'Tasks', es: 'Tareas' } },
  values: { risk: { low: { en: 'Low', es: 'Bajo' }, high: { en: 'High', es: 'Alto' } } },
  filters: [
    { type: 'period', label: { en: 'Created', es: 'Creadas' }, from: 'since', to: 'until', default: 'this_year' },
    {
      type: 'choice',
      label: { en: 'Risk', es: 'Riesgo' },
      param: 'risk',
      choices: [
        { value: 'low', label: { en: 'Low', es: 'Bajo' } },
        { value: 'high', label: { en: 'High', es: 'Alto' } },
      ],
    },
  ],
  indicators: [
    { ...tasks, label: { en: 'Tasks', es: 'Tareas' }, column: 'tasks', aggregate: 'sum', format: 'integer' },
    {
      ...tasks,
      label: { en: 'Open', es: 'Abiertas' },
      column: 'tasks',
      aggregate: 'sum',
      filter: { column: 'status', equals: 'open' },
      format: 'integer',
      tone: 'alert',
    },
  ],
  charts: [
    { ...tasks, type: 'bar', title: { en: 'Tasks by status', es: 'Tareas por estado' }, x: 'status', series: [{ y: 'tasks' }], highlight: [{ equals: 'open', tone: 'warn' }] },
    { ...tasks, type: 'donut', title: { en: 'Tasks by risk', es: 'Tareas por riesgo' }, x: 'risk', series: [{ y: 'tasks' }] },
    {
      ...tasks,
      type: 'heatmap',
      title: { en: 'Status and risk', es: 'Estado y riesgo' },
      x: 'status',
      y2: 'risk',
      series: [{ y: 'tasks' }],
    },
  ],
  tables: [{ ...tasks, title: { en: 'Largest groups', es: 'Los grupos mayores' }, columns: ['status', 'risk', 'tasks'], order: '-tasks', limit: 10 }],
  grouped: [
    {
      ...tasks,
      title: { en: 'By status and risk', es: 'Por estado y riesgo' },
      group_by: ['status', 'risk'],
      columns: [{ column: 'tasks', aggregate: 'sum', format: 'integer' }],
      detail: false,
    },
  ],
})
```

Agrega una entrada de menú para `app.task_report` (`capture-screen.md`, paso 2) y guarda. El reporte aparece en la app
abierta y se mantiene al día solo: cuando alguien captura o cambia una tarea, sus cifras y gráficas cambian solas.

`defineReport` solo le da sus tipos al archivo: así `npm run check` te dice, con la línea, una opción que no existe o
que falta. Los textos que se ven (`label`, `title`, `name`, `labels`, `values`) van en el idioma de la persona, como texto o como
mapa por idioma.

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

## Gráficas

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

Otras opciones: `granularity` (`hour`, `day` o `month`) agrupa una columna de fecha sin tocar el SQL (bar,
horizontal_bar, line, area, combo, pareto, pie, donut), en la zona horaria de quien mira (una `date` queda como se
guardó); `order` nombra una columna (`x` o la `y` de una serie, con `-` delante de mayor a menor); `limit` topa las
categorías (1 a 5000, 1000 por omisión; sankey, 100 por omisión; box, hasta 50); `detail: false` apaga el clic que
lista las filas detrás de una marca (hasta 500; gauge y radar no lo tienen). El calendario empieza la semana en el día
que usa el idioma de la persona.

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

Para leerlas mejor, `bar`, `horizontal_bar`, `line`, `area`, `combo`, `waterfall`, `pareto`, `goal` y `scatter` tienen
**zoom** (arrastrar sobre el dibujo, Ctrl o ⌘ con la rueda, o sus botones), y la **leyenda** de las de varias series o
rebanadas apaga y enciende cada una (no al 100 % ni en gantt). No hay que declarar nada.

`highlight` (bar, horizontal_bar, line, area, combo) **resalta** las categorías que cumplen una regla:
`{ equals }` mira el valor de `x`; con `column` (la `y` de una serie) también valen `greater_than` y `less_than`. `tone`
es `bad` (por omisión), `warn` o `good`, y `note` un texto corto junto al valor. La primera regla que se cumple gana.

## Filtros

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

## Tablas y vistas agrupadas

`tables` enseña filas de una consulta: `columns` (nombres, o `{ column, label, format, align, wrap }`, con `format` como
en los indicadores, `date` o `datetime`), `order` (cualquier columna, `-` delante de mayor a menor), `limit` (20 filas
por omisión, hasta 5000; debajo se dice cuántas hay), `highlight` (reglas con `column`; `row: true` tiñe la fila) y
`note`, un renglón al pie.

`grouped` junta filas en niveles que se abren y cierran, con subtotales en cada uno y el total general: `group_by` (1 a
5 columnas), `granularity` por columna de fecha, `open_levels` (niveles abiertos al empezar, 1 por omisión), `columns`
(como las de una tabla, más `aggregate` para resumirla, `band` y `visible`), `bands` (`{ name, label, color }`, sobre la
cabecera), `order` (una columna con agregado o una de `group_by`), `limit` (filas de detalle: 1000 por omisión, hasta
5000; los subtotales son siempre de todas), `detail: false` y `highlight`. Cada cabecera ordena con un clic. Un subtotal
suma lo que llegó de la consulta: los topes de la consulta son los del paso 1.

## Lo que la base hace por un reporte

- **Lo que no se comparte no se ve.** Si la persona le reserva a la IA un campo que una consulta lee, cada pieza
  (indicador, gráfica, tabla o vista agrupada) sobre esa consulta dice «Reservado» con el campo, nunca un 0 ni una gráfica vacía; el resto del reporte
  funciona. Cuando la persona lo vuelve a compartir, las cifras aparecen solas.
- **Una consulta, un permiso.** Todas las piezas sobre una consulta quedan reservadas juntas cuando se reserva un campo
  que lee. Pon un campo que la persona pueda reservar (un costo, un sueldo) en una consulta propia: el resto del reporte
  sigue sin él.
- **Los problemas en palabras, en su lugar.** Una columna que la consulta no devuelve, un `order` que no es serie, un
  tipo que no existe o una opción fuera de rango (un `limit` de 0, un `period` como `"2026-13"`, `bins` de 1) se dicen
  en su tarjeta, nombrándola; las demás siguen. Una `currency` que no existe o un `layout` que nombra una gráfica que no
  hay, repite una o deja una fuera se dicen en el reporte.
- **Señales, no números inventados.** Un total en cero, una meta en cero, un valor que no es número o un ciclo en un
  sankey se dicen bajo su gráfica.
- **Sus botones de exportar.** PDF, imprimir, los datos de cada pieza de las consultas de `exports` y el PNG de cada
  gráfica, para quien puede exportar: `export.md`.
- **También en el celular**, desde la página publicada, sin exportar ni imprimir: `own-view.md`.
- **Una lectura por consulta.** Las piezas sobre la misma consulta y los mismos parámetros comparten una lectura.

Un tipo de gráfica que la base no trae es una carpeta propia: `own-chart.md`. Para poner un reporte dentro de una vista
propia, `<Report report={…} />` de `@villapps/base` pinta lo mismo; `actions` y `pieceActions` son los huecos donde pones
botones junto al título del reporte y de cada pieza (reciben su consulta, sus parámetros y, en una gráfica, su `svg`).
