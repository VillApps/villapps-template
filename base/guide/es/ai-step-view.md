# La vista que corre un paso de IA

Una vista propia que lista las quejas recientes y corre, para una de ellas, el proceso que llama a un paso de IA.
Pertenece a `ai-step.md`, que declara el paso `app.classify_complaint` y escribe el proceso `attendComplaint` en
`app/screens/attend_complaints/process.ts`.

Una vista propia (`own-view.md`) lista las quejas recientes con una consulta y corre el proceso para una de ellas. Su
`runAiStep` sale de `useAiStep()`, ligado a esta app.

```json file=app/queries/recent_complaints.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.recent_complaints",
  "title": { "en": "Recent complaints", "es": "Quejas recientes" },
  "sql": "select id, customer, text from complaints order by id desc limit 50"
}
```

```json file=app/screens/attend_complaints/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.attend_complaints",
  "title": { "en": "Attend complaints", "es": "Atender quejas" },
  "view": "custom"
}
```

```tsx file=app/screens/attend_complaints/View.tsx
import { useState } from 'react'
import { EngineError, EngineErrorNotice, useAiStep, useEngine, useI18n, useQuery, useT, type ViewProps } from '@villapps/base'
import { attendComplaint, type Outcome } from './process'

export default function AttendComplaints({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const { client, appId } = useEngine()
  const runAiStep = useAiStep()
  const { records, loading, error } = useQuery('app.recent_complaints')
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({})
  const [failure, setFailure] = useState<EngineError | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  async function attend(id: number) {
    setBusy(id)
    setFailure(null)
    try {
      const outcome = await attendComplaint(runAiStep, client, appId, id)
      setOutcomes((all) => ({ ...all, [id]: outcome }))
    } catch (e) {
      // Stop and say why, in the engine's words (it names the step and the cause). Never guess a level.
      setFailure(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="attend-complaints">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {error ? <EngineErrorNotice error={error} /> : null}
      {failure ? <EngineErrorNotice error={failure} /> : null}
      {loading ? <p className="muted">{t('attend.loading')}</p> : null}
      <ul>
        {records.map((row) => {
          const id = Number(row.id)
          const outcome = outcomes[id]
          return (
            <li key={id} data-complaint={id}>
              <span>
                #{id} {String(row.text)}
              </span>{' '}
              <button type="button" disabled={busy !== null} onClick={() => attend(id)}>
                {busy === id ? t('attend.working') : t('attend.run')}
              </button>
              {outcome ? (
                <p className="muted">
                  {t(outcome.level === 'urgent' ? 'attend.urgent' : 'attend.normal', { reason: outcome.reason })}{' '}
                  {outcome.task === null ? t('attend.no_task') : t('attend.task', { task: outcome.task })}
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
```

Sus textos (`texts.md`):

```json fragment=messages
{
  "attend.loading": "Reading…",
  "attend.run": "Attend",
  "attend.working": "Attending…",
  "attend.urgent": "Urgent: {reason}",
  "attend.normal": "Normal: {reason}",
  "attend.task": "Task #{task} created.",
  "attend.no_task": "No task needed."
}
```

Y su entrada de menú (`capture-screen.md`, paso 2):

```json fragment=menu-entry
{ "label": { "en": "Attend complaints", "es": "Atender quejas" }, "icon": "table", "screen": "app.attend_complaints" }
```
