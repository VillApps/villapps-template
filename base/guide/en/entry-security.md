# What an entry protects, and what people see

What to tell the person about the safety of an entry, and where what came in or was refused is seen; part of `entry.md`.

An entry is a file `app/entries/<name>.json` (an `entry` atom) that says which capture screen it writes and which fields
it accepts; a person makes a link of it, and whoever has the link writes those fields and reads nothing (`entry.md`).

## What it protects and what it does not

Tell the person these as they are when they ask, or when the data is delicate:

- **What is sent passes through VillApps' servers, only encrypted.** The browser encrypts the form for that link's key
  before sending it; the servers keep the sealed message until the engine collects it (30 days at most), and cannot
  read it. The form itself (its title, its introduction, its labels and options) is not secret.
- **The page with the form is served by VillApps**: the encryption holds as long as VillApps serves the honest page.
- **A hook's notice exists in clear for an instant** in the memory of those servers, while it is encrypted: the other
  service cannot encrypt for your engine.
- **A leaked link, at worst, adds a record** (or writes its own record, if it is tied to one) that people see came
  through an entry. It can be revoked, and it reads nothing.
- The engine opens no port for this: it goes and collects.

## What people see

What came in is a normal record, with `entry:app.intake` as its author, and the Activity view shows it with the entry
as who and **Internet entry** as the way in. Making and revoking links is written in the audit log, which the owner and
the administrators read on the engine's screens. What was refused never reaches the app: the owner sees on the engine's
**Entries** screen, per link, why the engine revoked it if it did, how many sendings were refused and the last reason (`expired`, `used`, `unknown_field`,
`invalid_value`, `bad_signature`…), never the values; `links()` brings the same counts (`rejected`, `last_rejection`)
to a page of yours.
