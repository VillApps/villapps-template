# Los permisos son de la persona

Dos actores construyen la app: la **persona** dueña de la máquina, que puede todo, pero solo desde las pantallas
propias del motor; y la **IA** (el grupo `ai`: toda IA conectada a la app). Otras personas que agrega la dueña la usan
con su propio grupo, nunca por encima de la IA (`people.md`). La página de la app es código que escribe la IA,
así que actúa con los permisos de la IA y nunca con más. Lo hace valer el motor, no la plantilla, por todos los
caminos: el conector de la IA, una llamada directa a la API local del motor, la página y cada consulta.

## Lo que sigue para ti

- **Los archivos solo sugieren.** `suggested_grants` en un archivo se le muestra a la persona en las pantallas del
  motor como sugerencia; nada queda concedido hasta que ella lo concede. Editar un archivo para concederte algo no
  cambia nada.
- **Lo que la persona le reserva a la IA nunca llega a la página.** Un campo negado a la IA no viene en los registros
  que manda el motor (`denied_fields` lo nombra); una consulta que lo lee falla con `403 permission_denied`; una acción
  negada se rechaza con el átomo que nombra (`action:app.tasks.delete`, `field:app.tasks.cost`).
- **Conceder la app cubre lo que le agregues.** Si la persona le concedió a la IA la app entera, una pantalla,
  consulta o herramienta nueva queda cubierta en el acto. Si concedió pantallas sueltas, una nueva queda oculta hasta
  que la conceda.
- **Negar gana** sobre lo concedido arriba (la app, la pantalla).
- **Desde dónde y cuándo entra un grupo también es de la persona.** La regla de acceso de un grupo (desde dónde,
  horario) solo se pone en la pantalla del motor; la IA no tiene operación para ello (`people.md`, «La regla de
  acceso de un grupo»).
- **Exportar va aparte.** `action:app.tasks.export` (archivos, imprimir y PDF) no viene con conceder la app ni la
  pantalla: la persona lo concede a cada grupo, por sí solo. La IA nunca exporta, se le conceda lo que se le conceda
  (`export.md`).
- **Una carga y una fuente también son átomos**: `load:app.price_list` (y, sobre su pantalla destino, lo que escribe:
  `load.md`) y `source:app.accounting` (que pide cada una de sus consultas, además de la consulta: `source.md`).

## En una vista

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

- `useGrants()` contesta `isGranted(átomo)`, `isFieldDenied(pantalla, campo)`, `isActionDenied(pantalla, acción)` y
  `deniedFields(pantalla)`.
- `<EngineErrorNotice error={error} />` muestra un rechazo con el átomo que nombra; úsalo también para
  `useQuery(...).error`.
- La página solo puede **pedirle** al motor que abra una de sus pantallas: `record` (el registro completo, donde la
  persona ve y cambia cada campo; sin `record` abre uno vacío para crear), `grants` (permisos), `pending-changes`,
  `loads` (las cargas por confirmar y sus ajustes), `sources` (las fuentes externas), y `account`, `people` y `sharing`
  (`people.md`). Usa `<PanelButton panel=… args=…>` o `useOpenPanel()`. No puede leer esas pantallas, conceder,
  confirmar ni rechazar: esas rutas le contestan `403 audience_denied` a la página. Confirmar una
  carga y conectar una fuente también son de la persona, en las pantallas Cargas y Fuentes del motor.
- En una pantalla de captura la base ya hace todo esto: un campo reservado sale con su título como **reservado**
  (nunca como un control vacío) con un botón al registro completo; `WithheldField` de `@villapps/base` dibuja lo mismo
  en una vista tuya.

Cuando algo que construiste no le aparece a la IA, dile a la persona qué conceder y dónde: la entrada **Permisos**,
abajo en la barra lateral, abre la pantalla de permisos del motor.
