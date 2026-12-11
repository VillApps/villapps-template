# Permissions are the person's

Two actors build the app: the **person** who owns the machine, who can do everything, but only from the engine's own
screens; and the **AI** (the group `ai`: every AI connected to the app). Other people the owner adds use it through
their own group, never above the AI (`people.md`). The page of the app is code the AI writes, so
it acts with the AI's permissions and never more. The engine, not the template, enforces this on every path: the AI's
connector, a direct call to the engine's local API, the page and every query.

## What follows for you

- **Files only suggest.** `suggested_grants` in a file is shown to the person on the engine's screens as a suggestion;
  nothing is granted until the person grants it. Editing a file to grant yourself something changes nothing.
- **What the person keeps from the AI never reaches the page.** A field the AI was denied is absent from the records
  the engine sends (`denied_fields` names it); a query that reads it fails with `403 permission_denied`; a denied
  action is refused with the atom it names (`action:app.tasks.delete`, `field:app.tasks.cost`).
- **Granting the app covers what you add to it.** If the person granted the whole app to the AI, a new screen, query or
  tool is covered at once. If they granted single screens, a new one stays hidden until they grant it.
- **Denying wins** over what is granted above it (the app, the screen).
- **Where and when a group enters is the person's too.** A group's access rule (from where, hours) is set only on the
  engine's screen; the AI has no operation for it (`people.md`, "A group's access rule").
- **Exporting is apart.** `action:app.tasks.export` (files, printing and PDF) is not brought by granting the app or the
  screen: the person grants it to each group, by itself. The AI never exports, whatever it was granted (`export.md`).
- **A load and a source are atoms too**: `load:app.price_list` (and, on its target screen, what it writes: `load.md`) and
  `source:app.accounting` (which each of its queries asks for, besides the query: `source.md`).

## In a view

```json file=app/screens/task_list/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.task_list",
  "title": { "en": "My tasks", "es": "Mis tareas" },
  "view": "custom"
}
```

```tsx file=app/screens/task_list/View.tsx
import { EngineErrorNotice, PanelButton, useGrants, useI18n, useQuery, useT, type ViewProps } from '@villapps/base'

export default function TaskList({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const grants = useGrants()
  const { records, error } = useQuery('app.tasks_by_risk')
  // An action the person keeps from the AI is not offered.
  const canCreate = !grants.isActionDenied('app.tasks', 'create')

  return (
    <div className="task-list">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {error ? <EngineErrorNotice error={error} /> : null}
      {canCreate ? (
        <PanelButton panel="record" args={{ screen: 'app.tasks' }}>
          {t('task_list.new')}
        </PanelButton>
      ) : null}
      <ul>
        {records.map((row) => (
          <li key={String(row.id)}>
            {String(row.title)}{' '}
            <PanelButton panel="record" args={{ screen: 'app.tasks', record: Number(row.id) }}>
              {t('task_list.open')}
            </PanelButton>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

```json fragment=messages
{
  "task_list.new": "New task",
  "task_list.open": "Open the full record"
}
```

- `useGrants()` answers `isGranted(atom)`, `isFieldDenied(screen, field)`, `isActionDenied(screen, action)` and
  `deniedFields(screen)`.
- `<EngineErrorNotice error={error} />` shows a refusal with the atom it names; use it for `useQuery(...).error` too.
- The page can only **ask** the engine to open one of its screens: `record` (the full record, where the person sees
  and changes every field; without `record` it opens an empty one to create), `grants` (permissions),
  `pending-changes`, `loads` (loads waiting for confirmation and their settings), `sources` (external sources), and
  `account`, `people` and `sharing` (`people.md`). Use `<PanelButton panel=… args=…>` or `useOpenPanel()`. It cannot
  read those screens, grant, confirm or reject: those routes answer `403 audience_denied` to the page. Confirming a
  load and connecting a source are the person's as well, on the engine's Loads and Sources screens.
- In a capture screen the base already does all of this: a withheld field shows by its title as **withheld** (never
  as an empty control) with a button to the full record; `WithheldField` from `@villapps/base` draws the same in a
  view of yours.

When something you built does not show up for the AI, tell the person what to grant and where: the **Permissions**
entry at the bottom of the side bar opens the engine's permissions screen.
