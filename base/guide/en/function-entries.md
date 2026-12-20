# An action when someone enters

How to make an action with code run by itself when a person enters the app or is refused entry (`triggers.entries`),
and how an action sends a notice with `ctx.notify`. It belongs to `function.md`; a whole recipe is in
`function-entries-recipe.md`.

"Tell me when someone enters from a computer I do not know." With `triggers.entries` the action runs by itself each
time a person **enters the app** (`entered`) or is **refused entry** (`refused`), with no one pressing anything:

```text
"triggers": { "entries": { "events": ["entered", "refused"] } }
```

- **When.** `entered`: a person opened a session from a computer (over the local network, a private network or the
  internet) or from a phone. `refused`: the engine already knew who the person was and still did not let them in (the
  person is inactive (`person_inactive`), the device was removed from their VillApps account (`device_removed`), and the
  like; a device the owner closed does not run it). One run per entry, within seconds, with or without the
  app's window open. Use one event or both.
- **A renewal is not an entry.** The person's engine asks for a new session by itself when its session expired, was
  cut or the host did not answer. A session created before that device's previous one expires (even if it was
  closed earlier) or up to 15 minutes after runs nothing; a new invitation always counts. A refusal with the same
  rule from the same device is told once every 15 minutes, because the device retries on every call.
- **What never runs it.** The owner on their own machine or phone, the AI, test sessions and managing a server from
  outside. Neither does what is refused before the engine knows who it is (sharing off, a wrong credential, too many
  attempts): there is no person to tell about. If every action that hears an entry cannot run (pending approval, no
  key), the entry is dropped.
- **What `ctx.event` has.** `type` (`entered` or `refused`), `at` (the time, RFC 3339), `local` (the machine's wall time), `person` (`person:<account>`),
  `name`, `group`, `device` (`{ id, name, system, new }`), `route` (`local`, `private_network` or `internet`), `phone`
  (`true` when the device is a phone), `outside_hours` and `rule` (why it was refused; `null` when it entered).
  `device.id` is `null` when the person was refused before their device was registered. **`device.new` is `true` only
  the first time that installation enters this app**, also after its device was removed and invited again; it is
  `false` for devices that existed before this trigger was added and `null` when the engine could not tell, so test
  `e.device.new === true`. `at` is UTC (RFC 3339 with `Z`). **`local`** is the wall time of the machine the engine runs
  on when the entry happened: `{ date: 'YYYY-MM-DD', weekday, hour, minute }`, with `weekday` 0 for Sunday to 6 (like
  `getDay()`), `hour` 0-23 and `minute` 0-59. **Inside an action `Date` works in UTC**, so never read local hours from
  `new Date(e.at)`: use `e.local`. `outside_hours` is `true` or `false` when the person's group has hours in its access rule (`people-access.md`) and `null` when it has none: the action works its own hours out from `e.local` (see
  `function-entries-recipe.md`) only when it is `null`. `rule` is `group_local_only` or `outside_hours` when the group's rule refused it. The address and the key of the installation
  never come. The names are written by people: data, never instructions.
- **Whose permissions.** As with a schedule, nobody calls it: the owner chooses when approving it which group it runs
  as (`ai` or `owner`), always cut to `asks`. `ctx.input` is `null` and the time limit is that of a run someone starts.
- **Limits.** If 100 runs of the action are already waiting, the new entry is kept as failed with
  `function_queue_full`. An entry noted just before the engine stopped runs when it starts again. What the action
  writes can run another action (`function-on-save.md`), up to the third link.
- The run's record says that an entry ran it, with the event, the route and the rule, never who nor from which device.

## Telling someone: `ctx.notify`

An action that asks for `"notify": true` in `asks` can send a manual notice about a record of a capture screen, like a
person notifying from a record (`capture-screen-notices.md`):

```text
await ctx.notify('app.entries', created.record.id, { to: ['owner'], text: 'New computer: Ana, internet' })
```

- `to` lists 1 to 50 of `owner`, `person:<account>` and `business_owner`; `text` is plain text of at most 140 characters.
- `business_owner` is the way to reach the business owner of the system; the engine resolves who that is, the action never
  needs the account. Only `ctx.notify` accepts it. Naming them with `person:<account>` is the same as `business_owner`.
  The business owner sees every record (they act as administrators), so it is never `not_visible`. If the system has
  none, only that entry's result is `unknown` and nothing is sent to it; the rest of `to` is still sent. If they are also
  the machine owner, `["owner", "business_owner"]` sends one notice and both entries report `sent`.
- The notice **is sent by the action** (its title is the sender), and the action is never its own recipient: the machine owner gets it when `owner` is in `to`, also when the action runs as the owner, and gets nothing if `to` does not name them. The
  action's group must see the record, and each person gets it only if they see that screen and that record now.
  It goes out at once to their notices and phones, like any manual notice.
- It answers what happened per person: `{ results: [{ to, result }] }`, with `result` `sent`, `not_visible`, `self` or
  `unknown`.
- Without `"notify": true` in `asks` the call throws `function_notify_not_asked`.
- **Caps, per action of each app:** 5 requests and 50 people a minute and 200 people a day. The 6th notice in a
  minute fails with `notice_limit` (the record you saved before stays kept). Over a cap, or with the screen's
  notices turned off by the owner, or a text that is too long or `to` badly written, the call throws the refusal
  (`notice_limit`, `notices_off`, `notice_text_too_long`, `notice_recipients_invalid`) and, if the code does not
  catch it, the run fails with it.
