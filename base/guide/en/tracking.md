# Route tracking

"I want to see where my field people are." "Keep the path each delivery person took." A capture screen says so with
`tracking`: people's phones upload location points to the engine, and every point is a record of that screen, with its
list, its filters, its export and its per-record rules. Without `tracking` a screen works as always.

## 1. Declare it on the screen

```json file=app/screens/route_points/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.route_points",
  "title": { "en": "Route points", "es": "Puntos de recorrido" },
  "table": "route_points",
  "allows": ["delete"],
  "fields": [
    { "name": "position", "label": { "en": "Position", "es": "Posición" }, "type": "location" },
    { "name": "who", "label": { "en": "Person", "es": "Persona" }, "type": "text" },
    { "name": "captured", "label": { "en": "Captured", "es": "Capturado" }, "type": "datetime" }
  ],
  "list": { "columns": ["who", "captured", "position"] },
  "tracking": { "point": "position", "person": "who", "time": "captured" }
}
```

- `point`: a `location` field of the screen, where each location is kept.
- `person`: a `text` field of the screen. The engine writes there the account of the person who uploaded the point,
  like `to` in a notice (`capture-screen-notices.md`); `owner` if it is the owner.
- `time`: a `datetime` field of the screen, where the time the phone took the point is kept.
- `job` (optional): a `relation` field of the screen to the record of a job (an order, a visit). With it, the form of
  that record can show the route that was made for it.
- `schedule` (optional): 1 to 14 slots `{ "days", "from", "to" }`, with days `mon` to `sun`, times `HH:MM` (`to` may be
  `24:00`) and `from` before `to`, in the phone's local time. Outside them nothing is tracked. Two slots of the same
  day do not overlap, and one that crosses midnight is written as two.
- `delete_after_days` (optional): 1 to 730. How many days the points are kept (section 2).

```json fragment=screen-part
{
  "tracking": {
    "point": "position",
    "person": "who",
    "time": "captured",
    "job": "visit",
    "schedule": [{ "days": ["mon", "tue", "wed", "thu", "fri"], "from": "08:00", "to": "18:00" }],
    "delete_after_days": 90
  }
}
```

The engine rejects the file, naming the field and the rule, and the screen carries on with its last valid version, if:

- a field of `tracking` does not exist (`unknown_reference`) or is of another type (`tracking_field_type`), or one of
  the three the engine fills carries `pattern`, `min` or `max` (`tracking_field_rule`);
- another field, or the `job` one, is required without a default (`tracking_field_rule`): a point arrives without it;
- `allows` permits `create` or `edit`, or is missing (`tracking_allows`): write `"allows": ["delete"]` or `[]`;
- a slot is empty or overlaps another of the same day (`tracking_schedule`), the schedule or the number of days is out
  of the schema or there is an extra key;
- the screen carries `keeping.freeze`, `keeping.delete` or `keeping.retain`; only `keeping.log` is accepted
  (`tracking_keeping`);
- another screen points at this one with a `relation`, or this one carries `details` (`tracking_pointed`), or a load
  writes into it (`tracking_load_target`);
- the screen has a custom view.

## 2. Automatic deletion: the owner accepts it, not you

With `delete_after_days` and the owner's yes, the engine checks every day and deletes the points older than the period
**in force** and the routes that ended before it. It never touches the points of a route that is still open, a record
that no phone uploaded or that was there before `tracking` was declared, or anything of other screens. It records how
many it deleted, with no location data. The phone deletes its copies.

- **The period does not run by itself.** Setting it needs the **owner's** yes, on "Tracking", an engine screen opened
  from the one of their app: they see how many days and on which screen, and accept or not. **You cannot accept it**,
  nor can the page, nor the API with the AI's rights: until they accept, nothing is deleted. Tell them it is waiting for
  them there.
- That yes is bound to the screen and its time field. Later, when the declaration changes:
  - lengthening the period takes effect by itself;
  - shortening it asks for the yes again, and until they accept, the period they already accepted stays in force;
  - measuring it with another time field asks for the yes again, and until they accept nothing is deleted; renaming the
    screen or that field with `aliases` keeps the yes;
  - removing the period or `tracking` (or the screen) withdraws the yes: deletion stops, and setting it again asks
    again.
- The yes does not travel. A `.villa` or a backup carries the points but not the accepted period: on another machine
  nothing is deleted until its owner accepts again. Backups already made keep what was deleted afterwards.
- Removing `tracking` from the screen closes the open routes, lifts the seal and keeps every record: without a
  declaration there is no sweep to delete them.

## 3. What you tell the person

Before leaving this running, tell the owner, in plain words:

- Informing their people that their location is tracked, what for, when and for how long, and doing whatever the law
  where they work asks (notices, consent, limits on hours), is up to **them**. VillApps only asks each person to accept
  the notice on their phone; it does not replace what the owner must do. Do not give legal advice or assume the country.
- That tracking records only while the person has started it, and that the engine keeps nothing but the points the
  phone uploads.
- That by default points are kept forever: if they want a period, agree it with them and tell them the yes for deletion
  is theirs to give on "Tracking", the engine screen.
- That the location lives on their machine, in this app's database, and goes to no VillApps service.

Capture screens and permissions are asked for as always (`capture-screen.md`, `permissions.md`).

## More

- `tracking-phone.md` — how points enter (nobody creates or edits one), how the phone records a route, and who sees
  which points.
