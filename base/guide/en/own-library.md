# Use a library of your own

"Show me a chart of the open tasks by risk, drawn with this library." The base brings 21 chart types in reports
(`reports.md`) and a chart type can be your own (`own-chart.md`); when the person wants a particular library, the app can
bring it. A library of the app goes in `app/package.json`, never in the root `package.json` and never in `base/`.

## 1. Install it into the app

```sh
npm install chart.js -w app
```

`-w app` writes the dependency into `app/package.json`; the root `package.json` and `base/` stay as they are. The
example uses `chart.js`; any library published for the browser works the same way. Prefer a library that draws with
standard web features (SVG or canvas) and does not need a server.

## 2. The query and the screen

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

A short statement may go inline in `sql` instead of a `.sql` file (use one or the other).

```json file=app/screens/risk_chart/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.risk_chart",
  "title": { "en": "Risk chart", "es": "Gráfica de riesgo" },
  "view": "custom"
}
```

## 3. The view

The library draws inside an effect, so the base's error boundary would not see its errors: the view catches them
itself and shows them in its place.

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

Add a menu entry for `app.risk_chart` (`capture-screen.md`, step 2) and save. The development server prepares a newly
installed library the first time a view imports it and may reload the page once while it does; nothing needs
restarting.

## An action with code

An action with code (`function.md`) uses libraries the same way: `npm install <library> -w app` and an `index.js` that
imports it; the base makes the `main.js` the engine runs. Which libraries work there, and its limits, are in
`function.md`, section 11.

## Rules for libraries

- Install with `-w app`; never edit the root `package.json`, never copy a library into `base/`.
- Import the library only from your own files under `app/`. The base never imports anything of yours by name; it
  finds your views and field types by their place.
- After `git pull base …`, `package-lock.json` may conflict; it is regenerated (`update-the-base.md`).
- The page runs in the system's web view (`webviews.md`): a library that needs a specific browser, a server or
  Node.js APIs will not work there.
