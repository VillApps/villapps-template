# The button that makes the link

The page of the app where a person makes, copies and shares the link of an entry, and the rules of a link; part of
`entry.md`.

This example makes links of the entry `app.intake`, which fills a record of `app.intakes` tied to its appointment; both
are in `entry-update.md`. Only a person makes a link, never you.

`useEntries()` gives `createLink(entry, { record, expires_in, uses })`, `links(entry, record)`, `revoke(link)` and
`available()` (the entries the person using the page may make links of). Show the address in `url`, offer to copy it
and, where the system has it, to share it.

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

- `expires_in` and `uses` only **lower** what the entry declares (`max` otherwise). An entry that changes a record
  needs `record` (`entry_record_required`); one that creates takes none (`entry_record_not_allowed`).
- A frozen record (`kept-records.md`) takes no link (`record_frozen`); if it freezes later, what arrives through the link
  is refused with that reason, and if it is retired, with `record_missing`.
- `url` is there only while the link may be used (`state` is `live`). After that the state is `used`, `expired` or
  `revoked`. If VillApps' servers do not accept the link (`service_rejected`) or cannot be reached
  (`service_unreachable`), there is no link: the person tries again later.
- Keep the address whole: what follows the `#` is the key the browser encrypts with, and without it the form does not
  send. Never shorten it, save it in a record or write it to a log.
- `revoke(link.id)` closes a link at once, also for what was sent and not collected yet (even one that expired).
- Every sending spends a use, written or refused: a link with `uses: 1` that received something wrong is `used`.
- **A link keeps what it was made for.** If you then make the entry write to another screen, or take a field away from
  its form, the engine revokes the links already given (`revoked_reason`: `entry_changed`) and people have to make new
  ones; a field you add is never written through an older link. Say so before changing an entry that is in use.
- A refusal is the engine's error: show it with `EngineErrorNotice`; `entryRule(error)` gives its rule.
