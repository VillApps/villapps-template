# Usar una librería propia

«Muéstrame una gráfica de las tareas abiertas por riesgo, hecha con esta librería.» La base trae 21 tipos de gráfica
en los reportes (`reports.md`) y un tipo de gráfica puede ser propio (`own-chart.md`); cuando la persona quiere una
librería en particular, la app puede traerla. Una librería de la app va en `app/package.json`, nunca en el `package.json` de la raíz ni en `base/`.

## 1. Instálala en la app

```sh
npm install chart.js -w app
```

`-w app` escribe la dependencia en `app/package.json`; el `package.json` de la raíz y `base/` se quedan como están. El
ejemplo usa `chart.js`; cualquier librería publicada para el navegador funciona igual. Prefiere una que dibuje con
funciones estándar de la web (SVG o canvas) y que no necesite un servidor.

## 2. La consulta y la pantalla

```json file=app/queries/risk_counts.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.risk_counts",
  "title": { "en": "Open tasks by risk", "es": "Tareas abiertas por riesgo" },
  "description": { "en": "How many open tasks there are at each risk level.", "es": "Cuántas tareas abiertas hay en cada nivel de riesgo." },
  "sql": "select coalesce(risk, '') as risk, count(*)::integer as total from tasks where status = 'open' group by 1 order by 1"
}
```

Una sentencia corta puede ir en línea en `sql` en vez de un archivo `.sql` (usa uno u otro).

```json file=app/screens/risk_chart/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.risk_chart",
  "title": { "en": "Risk chart", "es": "Gráfica de riesgo" },
  "view": "custom"
}
```

## 3. La vista

La librería dibuja dentro de un efecto, así que el límite de error de la base no vería sus errores: la vista los
atrapa ella misma y los muestra en su lugar.

```tsx file=app/screens/risk_chart/View.tsx
import { useEffect, useRef, useState } from 'react'
import Chart from 'chart.js/auto'
import { EngineErrorNotice, useI18n, useQuery, useT, type ViewProps } from '@villapps/base'

export default function RiskChart({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [drawError, setDrawError] = useState<string | null>(null)
  const { records, error } = useQuery('app.risk_counts')

  useEffect(() => {
    if (!canvas.current) return
    let chart: { destroy(): void } | undefined
    try {
      chart = new Chart(canvas.current, {
        type: 'bar',
        data: {
          labels: records.map((row) => String(row.risk ?? '')),
          datasets: [{ label: t('risk_chart.tasks'), data: records.map((row) => Number(row.total ?? 0)) }],
        },
      })
      setDrawError(null)
    } catch (e) {
      // An error inside an effect never reaches the error boundary: show it here.
      setDrawError(e instanceof Error ? e.message : String(e))
    }
    return () => chart?.destroy()
  }, [records, t])

  return (
    <div className="risk-chart">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {error ? <EngineErrorNotice error={error} /> : null}
      {drawError ? (
        <p className="banner banner-error" role="alert">
          {t('risk_chart.failed')} {drawError}
        </p>
      ) : null}
      <canvas ref={canvas} aria-label={t('risk_chart.tasks')} role="img" />
    </div>
  )
}
```

```json fragment=messages
{
  "risk_chart.tasks": "Open tasks",
  "risk_chart.failed": "The chart could not be drawn:"
}
```

Agrega una entrada de menú para `app.risk_chart` (`capture-screen.md`, paso 2) y guarda. El servidor de desarrollo
prepara una librería recién instalada la primera vez que una vista la importa y puede recargar la página una vez
mientras lo hace; no hay que reiniciar nada.

## Una acción con código

Una acción con código (`function.md`) usa librerías igual: `npm install <librería> -w app` y un `index.js` que la
importe; la base hace el `main.js` que corre el motor. Qué librerías sirven ahí y sus límites están en `function.md`,
sección 11.

## Reglas para las librerías

- Instala con `-w app`; nunca edites el `package.json` de la raíz ni copies una librería dentro de `base/`.
- Importa la librería solo desde tus propios archivos de `app/`. La base nunca importa nada tuyo por nombre: encuentra
  tus vistas y tipos de campo por su lugar.
- Después de `git pull base …`, `package-lock.json` puede chocar; se regenera (`update-the-base.md`).
- La página corre en la vista web del sistema (`webviews.md`): una librería que necesite un navegador en particular,
  un servidor o las APIs de Node.js no funcionará ahí.
