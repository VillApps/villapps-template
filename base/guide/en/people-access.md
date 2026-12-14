# A group's access rule

The people of an app belong to groups (`people.md`). Each group, except the owner's and the AI's, can have a rule about
**from where** and **when** its people enter:

- **From where**: «Only from the local network», «From the local network and the virtual private network» or «From
  anywhere» (the default, no limit). A group that is not «From anywhere» cannot enter from the phone.
- **Hours** (optional): slots per weekday, in the wall time of the machine the engine runs on. Outside them the rule
  says what happens: **only notify** (they enter and the entry event marks `outside_hours`), **do not let in, but let
  finish** (a new entry is refused; whoever is inside keeps going until their session ends, a day at most) or **do not
  let in and take out** (a new entry is refused and whoever is inside is cut within a minute).

Only a person sets it, on the group's screen of the engine. The AI cannot: there is no operation for it, and editing a
file changes nothing. The rule of `admins` is set only by the owner, on their machine or from My servers. When asked,
tell the person where to do it (the engine's `people` screen, on the group) and what the options mean.

- The owner on their machine and their phone, the business owner and whoever administers the server from outside are
  never affected by a group's rule.
- With sharing on the internet off nobody enters by internet, whatever the rule says.
- A refusal says why in plain words (`403 permission_denied`, rule `group_local_only` or `outside_hours`); show the
  engine's message as with any refusal.
- The rule stays on the machine and is kept when the system is restored, like the permissions; it is never in a
  `.villa` file.
- An action that hears entries (`function-entries.md`) gets `outside_hours` as `true` or `false` when the group has
  hours and `null` when it has none.
