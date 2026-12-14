# Un tipo de gráfica propio

«Muéstrame las tareas por riesgo como filas de puntos.» Cuando ninguno de los 21 tipos de gráfica de la base
(`reports-charts.md`) sirve, un tipo de gráfica es una carpeta propia: `app/charts/<nombre>/Chart.tsx`. La base lo encuentra
por estar ahí y en un reporte se declara como `type: "app.<nombre>"`. No se edita nada de `base/` ni hay lista a la cual
agregarlo. El nombre de la carpeta empieza con minúscula y lleva solo minúsculas, cifras y `_` (`risk_dots`, no
`Risk-Dots`): una carpeta con otro nombre no es un tipo de gráfica, y un reporte que lo pida lo dice con esta regla.

## 1. La gráfica

`Chart.tsx` exporta por omisión un componente que recibe `ChartProps`: `chart` (su declaración, con todas las opciones
que le des), `rows` (las filas de su consulta, por nombre de columna), `columns`, `format` (números, grupos y textos en
el idioma de la persona) y, si la gráfica abre el detalle, `onSelect`.

```tsx file=app/charts/risk_dots/Chart.tsx
import { aggregate, groupBy, keyOf, type ChartProps, type OwnChart } from '@villapps/base'

type RiskDots = OwnChart & { x: string; y: string }

export default function RiskDotsChart({ chart, rows, format, onSelect }: ChartProps<RiskDots>) {
  const groups = [...groupBy(rows, (row) => keyOf(row[chart.x])).entries()].sort(([a], [b]) => format.compare(a, b))
  return (
    <ul className="risk-dots">
      {groups.map(([key, list]) => {
        const dots = aggregate(list, chart.y, 'sum') ?? 0
        return (
          <li key={String(key)}>
            <button type="button" onClick={() => onSelect?.({ label: format.key(key, undefined, chart.x), match: (row) => keyOf(row[chart.x]) === key })}>
              {format.key(key, undefined, chart.x)}
            </button>{' '}
            <span aria-label={format.number(dots, 'integer')}>{Number.isFinite(dots) ? '●'.repeat(Math.max(0, Math.round(dots))) : format.number(dots)}</span>
          </li>
        )
      })}
    </ul>
  )
}
```

## 2. Úsala en un reporte

```json file=app/screens/risk_dots/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.risk_dots",
  "title": { "en": "Risk dots", "es": "Puntos de riesgo" },
  "view": "custom"
}
```

```ts file=app/screens/risk_dots/report.ts
import { defineReport } from '@villapps/base'

export default defineReport({
  charts: [{ query: 'app.task_report', type: 'app.risk_dots', title: { en: 'Tasks by risk', es: 'Tareas por riesgo' }, x: 'risk', y: 'tasks' }],
})
```

La consulta `app.task_report` es la de `reports.md`. Agrega una entrada de menú para `app.risk_dots` y guarda: la
gráfica aparece en la app abierta.

## Lo que la base hace por tu gráfica

- **Su tarjeta.** El título, leer la consulta, mantenerla al día, «Reservado» cuando la persona le reserva a la IA un
  campo que lee, una columna que la consulta no devuelve (si la nombraste `x`, `y2`, `series[].y` y parecidas) y la
  tabla de filas detrás de lo que `onSelect` eligió: todo eso es de la base. Tu componente solo dibuja las filas que
  recibe.
- **Su dibujo.** Si dibujas un `<svg>`, ponle `ref={svgRef}` (también en `ChartProps`): así la base puede exportarlo como
  imagen (`export.md`). Una gráfica que dibuja otra cosa no tiene imagen que exportar, y la base lo dice.
- **Su propio límite de error.** Si `Chart.tsx` no carga o falla al dibujar, su error sale en su tarjeta y el resto del
  reporte sigue.
- **Ayudas.** De `@villapps/base`: `groupBy`, `keyOf` (el grupo de un valor, también por `hour`, `day` o `month` en
  `format.timeZone`), `aggregate` (`sum`, `avg`, `max`, `min`, `count` como los hace SQL; un valor que no es número
  vuelve `NaN` el resultado) y `toNumber` (los decimales llegan como texto). `format.compare` ordena los grupos en el
  idioma de la persona. La consulta resume en su SQL (`reports.md`, paso 1): tu gráfica suma filas ya agrupadas.
  También sirve una librería propia (`own-library.md`).
- **El nombre de cada valor.** Pasa la columna como último argumento, `format.key(key, undefined, chart.x)` o
  `format.cell(value, type, column)`, y obtienes el nombre que le da `values` del reporte (`reports-charts.md`); sin la
  columna, o con un valor que no nombra, el valor tal cual. `format.name(column, value)` da solo ese nombre, o
  `undefined`. Compara y escoge por el valor guardado (`keyOf`), como hace el ejemplo.
- **Un tipo tuyo nunca reemplaza uno de la base**: los de la base se nombran sin `app.`.
