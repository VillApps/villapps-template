# An own view with a query

"Show me the open tasks with their risk as a colour." When the capture screen is not enough, a screen draws itself
with a `View.tsx` of your own. A view never touches the database: it reads through a **query atom**, which the engine
runs with the permissions of the AI.

## 1. The query

`app/queries/<name>.json` plus one read-only SQL statement, here in `<name>.sql` next to it. Tables and fields are
called by the names in their `screen.json`. Parameters bind by position: `$1` is `params[0]`, `$2` is `params[1]`.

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

- Anything that is not a single read is rejected with its file (rule `sql_not_single_read`).
- A missing optional parameter binds its `default`, or SQL `null`.
- A query has a time limit and a row cap (`max_rows`, never above the engine's own cap); beyond it the result says
  `truncated: true`.
- If the person keeps a field from the AI, a query that reads it fails with `403 permission_denied` naming the field:
  the query never reads more than the AI may.

## 2. The screen and its view

A screen with `"view": "custom"` has no table, fields or list. Its `View.tsx`, in the same folder, is found by being
there.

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

Its texts go in `app/messages/en.json` and `app/messages/es.json` (`texts.md`):

```json fragment=messages
{
  "risk_board.loading": "Reading…",
  "risk_board.retry": "Read again",
  "risk_board.empty": "No open tasks."
}
```

Add a menu entry for `app.risk_board` (`capture-screen.md`, step 2) and save. The board appears in the open app.

## What the base does for a view

- **It keeps itself up to date.** `useQuery(id, params)` returns `{ records, data, loading, refreshing, error,
  refetch }`. It listens to the engine's change stream and reads again only the queries that read a table that
  changed: when anyone captures or edits a task, the board changes by itself. Do not poll.
- **Its own error boundary.** Each view is loaded apart and wrapped in its own error boundary: if `View.tsx` fails to
  load or throws while drawing, its error shows in its place with a button to try again, and the menu and every other
  screen keep working. The boundary does **not** catch errors thrown later, in an effect, a timer or a promise:
  catch those yourself and show them (`own-library.md` shows how).
- **Refusals in words.** `<EngineErrorNotice error={error} />` shows an engine error with the atom it names, for
  example a field the person keeps from the AI.
- **What you may import** is only what `@villapps/base` exports (`base/public/index.ts`), plus React and your own
  libraries; in a test, also `@villapps/base/testing` (`base/public/testing.ts`). Never import from `base/ui`,
  `base/sdk`, `base/testing` or other files of `base/` directly.
- **Both reading directions.** The page is right to left in Arabic: write `margin-inline-start`, `padding-inline-end`
  and `text-align: start`, never left or right, and it works both ways.
- **CSS is global.** A stylesheet you import applies to the whole page: start your selectors with a class of your
  own (`.risk-board …`). The base's colours are CSS variables (`--bg`, `--surface`, `--text`, `--muted`, `--border`,
  `--accent`, `--accent-text`, `--danger`, `--ok-bg`, `--warn-bg`, `--error-bg`) that also change in dark mode. Write
  over `--accent` with `--accent-text`: without a brand color the accent is ink, black in light and white in dark.

How a screen should look (compact, few words, measures by name, one primary button): `good-practices.md`. The ready-made
pieces (button, chip, steps, long list, empty screen) to build it with: `ready-pieces.md`.

To read the engine's log of writes in a view, `useAudit({ group, screen })` from `@villapps/base` returns it by
pages, newest first. With the view open while writes keep coming it keeps about 200 (or as far as the person got with
"more") and drops the oldest; "more" brings them back. Every app already has the **Activity** view from the base, with
nothing to declare.

A query can read another database, live: `source.md`. The `exports` of the screen are the queries whose rows the person may
export from it, with a button you put: `export.md`.

A view can also run a process with a step the AI resolves (`useAiStep()`): see `ai-step.md`.

## More

- `own-view-action.md` — a button of the view that runs an action with code (`useFunction`, `runAndWait`) and shows
  its result, its failure or its refusal.
- `own-view-phone.md` — what changes on the phone: 390 px wide, nothing loaded from outside, no storage, devices,
  AI steps or audit log.
