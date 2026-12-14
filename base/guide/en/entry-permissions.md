# Who can make a link, and what it needs

Who may make the link of an entry, what the engine needs and what revokes a link; part of `entry.md`.

An entry is a file `app/entries/<name>.json` (an `entry` atom) that says which capture screen it writes and which fields
it accepts; a person makes a link of it, and whoever has the link writes those fields and reads nothing (`entry.md`).

- **The owner**, of any entry. **Anyone else, and the app's page, only of a form**, if they were granted
  `entry:app.intake` (or the whole app) and could do that same write themselves: create or edit in that screen, every
  declared field and, for a record, that record. The owner's own page acts with the AI's grants (`permissions.md`), so
  what the owner kept from the AI is refused there too. A hook is refused to everyone but the owner (`owner_only`).
- **A group with a row rule on that table** makes no link of an entry that creates there, nor of one that writes the
  field the rule looks at (`entry_row_rule`), because what is sent is written without row rules: the owner makes it.
- **On the app page each one, the owner too, sees and revokes only the links they made there.** The engine's **Entries**
  screen shows all of them to the owner.
- **A link lasts while whoever made it could make it.** If they leave the app, or they (or the AI, for the owner's page)
  lose the entry, the action or a field, the engine revokes it (`revoked_reason`: `creator_lost_permission`).
- **An engine in server mode with an account that has the paid connection.** On the owner's own computer a link is
  refused (`entries_need_server`; without an account, `account_required`) and `available()` is empty: somewhere has to
  be on to collect what arrives. If the engine is off for a while, what was sent waits up to 30 days; if the entry is
  missing or has errors, what was sent waits one day and is then refused (`entry_unavailable`).
- At most 500 open links in one app (`entry_links_full`).
- **After restoring a backup, links are made again.** Links are not in the backup: what is sent through the ones given
  before is not written, and the engine revokes them by itself when the app was restored in place. The secret of a hook
  stays when the app is restored in place, on the same machine, and still has that hook; restored as another app or on
  another machine, it is typed again.
- If the computer is removed from its account, the engine revokes the links it gave (`account_changed`), even if it is
  linked again: make new ones.
