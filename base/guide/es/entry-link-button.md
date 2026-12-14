# El botón que crea la liga

La página de la app donde una persona crea, copia y comparte la liga de una entrada, y las reglas de una liga; parte de
`entry.md`.

Este ejemplo crea ligas de la entrada `app.intake`, que llena un registro de `app.intakes` atado a su cita; las dos
están en `entry-update.md`. Solo una persona crea una liga, nunca tú.

`useEntries()` da `createLink(entrada, { record, expires_in, uses })`, `links(entrada, registro)`, `revoke(liga)` y
`available()` (las entradas para las que quien usa la página puede crear ligas). Muestra la dirección que viene en
`url`, ofrece copiarla y, donde el sistema lo tenga, compartirla.

```json file=app/queries/appointments_intake.json
{
  "$schema": "../../base/schemas/query.schema.json",
  "kind": "query",
  "id": "app.appointments_intake",
  "title": { "en": "Appointments and their form", "es": "Citas y su formulario" },
  "sql": "select a.id, a.patient, max(i.id) as intake, coalesce(bool_or(i.reason is not null), false) as answered from appointments a left join intakes i on i.appointment = a.id group by a.id, a.patient order by a.id desc"
}
```

```json file=app/screens/intake_links/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.intake_links",
  "title": { "en": "Forms for patients", "es": "Formularios para pacientes" },
  "view": "custom"
}
```

```tsx file=app/screens/intake_links/View.tsx
import { useState } from 'react'
import { EngineError, EngineErrorNotice, useEngine, useEntries, useI18n, useQuery, useT, type EntryLink, type ViewProps } from '@villapps/base'

export default function IntakeLinks({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const { client, appId } = useEngine()
  const { createLink } = useEntries()
  const { records, error } = useQuery('app.appointments_intake')
  const [link, setLink] = useState<EntryLink | null>(null)
  const [refused, setRefused] = useState<EngineError | null>(null)

  async function make(appointment: number, intake: number | null) {
    setLink(null)
    setRefused(null)
    try {
      // The form changes a record that already points to its appointment: an entry never writes a relation.
      const record = intake ?? Number((await client.createRecord(appId, 'app.intakes', { appointment })).record.id)
      setLink(await createLink('app.intake', { record }))
    } catch (e) {
      if (!(e instanceof EngineError)) throw e
      setRefused(e)
    }
  }

  return (
    <div className="intake-links">
      <header className="screen-header">
        <h1>{text(screen.title)}</h1>
      </header>
      {error ? <EngineErrorNotice error={error} /> : null}
      {refused ? <EngineErrorNotice error={refused} /> : null}
      {link ? <ShareLink link={link} /> : null}
      <ul>
        {records.map((row) => (
          <li key={String(row.id)}>
            {String(row.patient)}{' '}
            {row.answered ? (
              <span className="muted">{t('intake_links.answered')}</span>
            ) : (
              <button type="button" onClick={() => make(Number(row.id), row.intake === null ? null : Number(row.intake))}>
                {t('intake_links.make')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ShareLink({ link }: { link: EntryLink }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const url = link.url ?? ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      // Without access to the clipboard the address stays in view, to be copied by hand.
      setCopied(false)
    }
  }

  return (
    <p>
      <input readOnly value={url} aria-label={t('intake_links.address')} onFocus={(e) => e.target.select()} />{' '}
      <button type="button" onClick={copy}>
        {copied ? t('intake_links.copied') : t('intake_links.copy')}
      </button>{' '}
      {typeof navigator.share === 'function' ? (
        // Closing the system's share sheet rejects: it is not a failure.
        <button type="button" onClick={() => void navigator.share({ url }).catch(() => undefined)}>
          {t('intake_links.share')}
        </button>
      ) : null}
    </p>
  )
}
```

```json fragment=messages
{
  "intake_links.make": "Make the link",
  "intake_links.answered": "Answered",
  "intake_links.address": "Address to send",
  "intake_links.copy": "Copy",
  "intake_links.copied": "Copied",
  "intake_links.share": "Share"
}
```

- `expires_in` y `uses` solo **bajan** lo que declara la entrada (si no, `max`). Una entrada que cambia un registro
  necesita `record` (`entry_record_required`); una que crea no lleva ninguno (`entry_record_not_allowed`).
- De un registro congelado (`kept-records.md`) no se crea una liga (`record_frozen`); si se congela después, lo que llega
  por ella se rechaza con esa razón, y si se retira, con `record_missing`.
- `url` viene solo mientras la liga puede usarse (`state` es `live`). Después el estado es `used`, `expired` o
  `revoked`. Si los servidores de VillApps no aceptan la liga (`service_rejected`) o no se alcanzan
  (`service_unreachable`), no hay liga: la persona lo intenta más tarde.
- Conserva la dirección entera: lo que sigue al `#` es la llave con que cifra el navegador, y sin ella el formulario no
  se envía. Nunca la acortes, la guardes en un registro ni la escribas en una bitácora.
- `revoke(link.id)` cierra una liga al instante, también para lo enviado que aún no se recoge (aunque ya venciera).
- Cada envío gasta un uso, se escriba o se rechace: una liga con `uses: 1` que recibió algo mal queda `used`.
- **Una liga conserva aquello para lo que se creó.** Si después haces que la entrada escriba en otra pantalla, o le quitas
  un campo a su formulario, el motor revoca las ligas ya dadas (`revoked_reason`: `entry_changed`) y las personas tienen
  que crear otras; un campo que agregues nunca se escribe por una liga anterior. Dilo antes de cambiar una entrada en uso.
- Un rechazo es el error del motor: muéstralo con `EngineErrorNotice`; `entryRule(error)` da su regla.
