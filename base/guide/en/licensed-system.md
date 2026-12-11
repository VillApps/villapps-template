# A system with a license

Someone can make an app and sell it to businesses as a **system**: each business runs it as an *instance* of a published
version, and pays for a **license**. The engine enforces the license, for everybody, the owner included; nothing in
`app/` or in the page can lift it. This page is for whoever makes the system. What a business may add over a system it
bought is in `own-layer.md`.

An app without a license is free and nothing here applies to it: the page shows no license notice.

## What the license does

| State | What works |
|---|---|
| active | everything the plan includes |
| grace (the license ended, its days of grace have not) | the same, with a notice that says the date it blocks |
| expired, or not activated yet | view (files too), query, export and back up; nothing is saved (no uploads, no undo, no change of a screen's layout or the brand), except what the system declares as allowed when expired |
| a person without a seat | view, query and export; nothing is saved, not even what is allowed when expired |

- **Nothing is deleted** by a license, and reading and exporting are never cut. When a license arrives, everything comes
  back without restarting anything.
- What protects sensitive data (`kept-records.md`) is never closed: frozen and retired records stay kept, reads and
  prints are noted, the log can be checked and the owner purges what is past its retention.
- What the plan leaves out is not offered: it is not in the menu, the page or the AI connector, and a call to it answers
  `403 permission_denied` with the rule `license_outside_plan`. Its data stays and is exported.
- The other two refusals are `license_read_only` and `license_no_seat`.
- The owner activates the instance with the code the business received and gives the seats, on the engine's screens. An
  AI never activates a license nor gives seats.

## Declare it

The key `license` of `app/app.json` (`reference/app.md` has each rule). It only **declares**: whoever registers the
version of the system on the license server registers this block with it, and what the engine enforces is the signed
license the server issues, never the file. Changing the file of an installed copy gains nothing.

```text
{
  "kind": "app",
  "id": "clinic",
  "title": { "en": "Clinic", "es": "Clínica" },
  "language": "en",
  "api_version": "1.0",
  "license": {
    "grace_days": 7,
    "allowed_when_expired": ["action:app.appointments.edit", "function:app.cancel_appointment"],
    "plans": {
      "basico": ["screen:app.reports", "query:app.income", "function:app.close_month"],
      "completo": []
    }
  }
}
```

- `grace_days` (0 to 90): the days everything still works, with a notice, once the license ends.
- `allowed_when_expired`: what still works once expired, for what cannot wait or the law obliges to record. Actions that
  write (`action:app.<screen>.create`, `edit` or `delete`), functions, tools and AI steps. An allowed function
  writes only what its `asks.writes` names, so prefer "cancel" as a function over opening the whole edit of a screen.
  Reading and exporting are not listed: they always work.
- `plans`: by plan name, the atoms that plan **leaves out**: screens, queries, tools, functions and AI steps. Fields and
  actions follow their screen; a menu hides by itself what is not seen. A plan with an empty list leaves out nothing.
- A plan that leaves out a screen should leave out its queries, tools and functions too: each one is looked at by itself.
- A reference to an atom the app does not have is the warning `license_unknown_atom`.

## Build it and test it

- **In the app's folder the block does nothing** (warning `license_needs_system`): develop the system as a free app.
- The license takes effect in an instance of a published version. Once a system has a licensed instance on an engine,
  every instance of it there is licensed, whatever the file says.
- A version the license server does not know yet keeps working, but its new atoms are outside the plan and nothing counts
  as allowed when expired, until it is registered (`license_unregistered_version`, which the app tells the owner).
- Register each new version, with its block, before the businesses update to it. Its registration card, the one you
  register on the license server, comes from the engine where it is installed: on its people screen, "Registration
  card", for the version the app runs (a photo without the block `license` is refused). It carries the plans: the
  owner asks for it, never the AI.
- Then publish the version on the license server as the one on offer: the licenses it issues carry it as `offer`. The
  engine brings it by itself and checks it; it changes no instance, and new instances are still made on the previous
  one until it is applied. To withdraw it, stop offering it: it goes away as the licenses are refreshed.
- Applying it is the owner's act, on the engine's people screen (`updateSystem`). The page tells whoever administers
  that the version is ready, or why it could not be brought; an admin is told that only the owner applies it.

## What the page shows

The base shows all of it, in the person's language, and updates it by itself: the grace notice, read-only and where to
pay, not activated, without a seat, a new version ready to apply (to whoever administers), and what does not fit in
the license. A person who holds a seat while the business keeps its subscription alive and has paid at least one
charge has their VillApps account in good standing without paying their own (Terms of Service, clause 12); they are
told that, with their permission, they can stop their own charge, when the license server gives the address; they can
dismiss it, and it does not come back while the page stays open. A capture
screen does not offer what the engine denies and says why; a `403` says the reason of the license
(`EngineErrorNotice`).

Your own views need nothing special: ask `useGrants()` before offering a write (`permissions.md`) and show errors with
`EngineErrorNotice`. If a view wants to say more, `useEngine().status?.license` is the license (`LicenseStatus`), absent
in a free app. In a test, `fake.setLicense({ state: 'expired' })` of the `FakeEngine` puts one, and
`fake.deny('action:app.appointments.create', { rule: 'license_read_only' })` what it denies.
