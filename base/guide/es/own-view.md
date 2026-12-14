# Una vista propia con una consulta

«Muéstrame las tareas abiertas con su riesgo como color.» Cuando la pantalla de captura no alcanza, una pantalla se
dibuja sola con una `View.tsx` propia. Una vista nunca toca la base de datos: lee con un **átomo de consulta**, que el
motor corre con los permisos de la IA.

## 1. La consulta

`app/queries/<nombre>.json` más una sola sentencia SQL de lectura, aquí en `<nombre>.sql` a su lado. Las tablas y los
campos se llaman con los nombres de su `screen.json`. Los parámetros se ligan por posición: `$1` es `params[0]`, `$2`
es `params[1]`.

```json file=app/queries/tasks_by_risk.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.tasks_by_risk",
  "title": { "en": "Tasks with their risk", "es": "Tareas con su riesgo" },
  "sql_file": "tasks_by_risk.sql",
  "params": [
    {
      "name": "status",
      "type": "text",
      "description": { "en": "Only tasks in this status; without it, every task.", "es": "Solo las tareas en este estado; sin él, todas." }
    }
  ]
}
```

```sql file=app/queries/tasks_by_risk.sql
select id, title, risk
from tasks
where $1::text is null or status = $1
order by id desc
```

- Lo que no sea una sola lectura se rechaza con su archivo (regla `sql_not_single_read`).
- Un parámetro opcional que falta se liga a su `default`, o a `null` de SQL.
- Una consulta tiene tiempo límite y tope de filas (`max_rows`, nunca arriba del tope del motor); pasado el tope, el
  resultado dice `truncated: true`.
- Si la persona le reserva a la IA un campo, la consulta que lo lee falla con `403 permission_denied` y nombra el
  campo: la consulta nunca lee más de lo que la IA puede.

## 2. La pantalla y su vista

Una pantalla con `"view": "custom"` no tiene tabla, campos ni lista. Su `View.tsx`, en la misma carpeta, se encuentra
por estar ahí.

```json file=app/screens/risk_board/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.risk_board",
  "title": { "en": "Risk board", "es": "Tablero de riesgo" },
  "view": "custom",
  "exports": ["app.tasks_by_risk"]
}
```

```tsx file=app/screens/risk_board/View.tsx
import { EngineErrorNotice, useI18n, useQuery, useT, type ViewProps } from '@villapps/base'
import './risk_board.css'

// The colours come from the base's own palette, so they also work in dark mode.
const COLOURS: Record<string, string> = {
  low: 'var(--ok-bg)',
  medium: 'var(--warn-bg)',
  high: 'var(--error-bg)',
}

export default function RiskBoard({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const { records, loading, error, refetch } = useQuery('app.tasks_by_risk', { status: 'open' })

  return (
    <div className="risk-board">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {error ? (
        <EngineErrorNotice error={error}>
          <button type="button" onClick={refetch}>
            {t('risk_board.retry')}
          </button>
        </EngineErrorNotice>
      ) : null}
      {loading ? <p className="muted">{t('risk_board.loading')}</p> : null}
      {!loading && records.length === 0 ? <p className="muted">{t('risk_board.empty')}</p> : null}
      <ul>
        {records.map((row) => (
          <li key={String(row.id)} style={{ background: COLOURS[String(row.risk)] ?? 'transparent' }}>
            {String(row.title)} <span className="muted">{String(row.risk ?? '')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

```css file=app/screens/risk_board/risk_board.css
.risk-board ul {
  list-style: none;
  padding: 0;
  display: grid;
  gap: var(--space-3);
}

.risk-board li {
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
```

Sus textos van en `app/messages/en.json` y `app/messages/es.json` (`texts.md`):

```json fragment=messages
{
  "risk_board.loading": "Reading…",
  "risk_board.retry": "Read again",
  "risk_board.empty": "No open tasks."
}
```

Agrega una entrada de menú para `app.risk_board` (`capture-screen.md`, paso 2) y guarda. El tablero aparece en la app
abierta.

## Lo que la base hace por una vista

- **Se mantiene al día sola.** `useQuery(id, params)` devuelve `{ records, data, loading, refreshing, error, refetch
  }`. Escucha el flujo de cambios del motor y vuelve a leer solo las consultas que leen una tabla que cambió: cuando
  alguien captura o edita una tarea, el tablero cambia solo. No consultes a cada rato.
- **Su propio límite de error.** Cada vista se carga aparte y va envuelta en su propio límite de error: si `View.tsx`
  no se puede cargar o truena al dibujarse, su error sale en su lugar con un botón para reintentar, y el menú y todas
  las demás pantallas siguen funcionando. El límite **no** atrapa los errores que se lanzan después, en un efecto, un
  temporizador o una promesa: atrápalos tú y muéstralos (`own-library.md` enseña cómo).
- **Rechazos en palabras.** `<EngineErrorNotice error={error} />` muestra un error del motor con el átomo que nombra,
  por ejemplo un campo que la persona le reserva a la IA.
- **Lo que puedes importar** es solo lo que exporta `@villapps/base` (`base/public/index.ts`), más React y tus propias
  librerías; en una prueba, también `@villapps/base/testing` (`base/public/testing.ts`). Nunca importes directo de
  `base/ui`, `base/sdk`, `base/testing` ni otros archivos de `base/`.
- **Los dos sentidos de lectura.** En árabe la página va de derecha a izquierda: escribe `margin-inline-start`,
  `padding-inline-end` y `text-align: start`, nunca izquierda o derecha, y sirve en los dos.
- **El CSS es global.** Una hoja de estilos que importas vale para toda la página: empieza tus selectores con una clase
  propia (`.risk-board …`). Los colores de la base son variables de CSS (`--bg`, `--surface`, `--text`, `--muted`,
  `--border`, `--accent`, `--accent-text`, `--danger`, `--ok-bg`, `--warn-bg`, `--error-bg`) que también cambian en modo oscuro.
  Sobre `--accent` escribe con `--accent-text`: sin color de marca el acento es la tinta, negra en claro y blanca en oscuro.

Cómo debe verse una pantalla (compacta, pocas palabras, medidas con nombre, un solo botón principal): `good-practices.md`.
Las piezas hechas (botón, etiqueta, pasos, lista larga, pantalla vacía) para armarla: `ready-pieces.md`.

Para leer en una vista la bitácora de escrituras del motor, `useAudit({ group, screen })` de `@villapps/base` la
devuelve por páginas, la más reciente primero. Con la vista abierta mientras llegan escrituras guarda unas 200 (o
hasta donde la persona llegó con «más») y suelta las más viejas; «más» las vuelve a traer. Toda app ya trae de la base
la vista de **Actividad**, sin declarar nada.

Una consulta puede leer otra base, en vivo: `source.md`. Los `exports` de la pantalla son las consultas cuyas filas la
persona puede exportar desde ella, con un botón que pones tú: `export.md`.

Una vista también puede correr un proceso con un paso que resuelve la IA (`useAiStep()`): ve `ai-step.md`.

## Más

- `own-view-action.md` — un botón de la vista que corre una acción con código (`useFunction`, `runAndWait`) y muestra su
  resultado, su falla o su rechazo.
- `own-view-phone.md` — lo que cambia en el celular: 390 px de ancho, nada cargado de fuera, sin almacenamiento,
  dispositivos, pasos de IA ni bitácora.
