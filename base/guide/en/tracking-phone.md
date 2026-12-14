# Route points and the phone

How the points of a screen with `tracking` enter, how the phone records a route and who sees which points. It belongs to
`tracking.md`, which declares `tracking` on a capture screen: people's phones upload location points to the engine, and
every point is a record of that screen.

## Nobody creates or edits a point

Points enter only through the engine operation that takes the phone's batches. Neither you, nor the app page, nor the
API, nor an action with code, nor a batch, nor a load, nor undoing, nor a person by hand in a form creates or edits a
point: the app's database rejects it with `409 conflict`, rule `tracking_point_sealed`, the owner included. Records the
screen already had before `tracking` was declared stay and are not edited either.

- A screen with `tracking` declares `allows` without `create` or `edit`. Leave it `delete` or
  nothing: without delete, a job that already has points could not be deleted. The page lists the points and offers
  no "Add" and no saving of changes.
- Do not write a point with the `capture` tool to "try it out": there is no way to, and do not make up locations.
- Deleting a point by hand is possible if `allows` leaves it. Activity records it **without** its location: the audit
  log keeps no point.

## How the phone records

The phone records only when **the person** starts their route, on their phone, after accepting the location notice.
They can pause or end it whenever they like. You cannot start it, and the owner does not start it for them.

- With a `schedule`, the phone does not start outside it and the route stops on leaving it. The engine also checks it
  with the time each point carries: what arrives outside the schedule does not enter.
- The engine also refuses a point taken after the route ended, while the screen's tracking was off, from a person who
  has since been removed, or older than the period **in force**. That period exists only once the owner accepts it
  (section 2 of `tracking.md`): declaring `delete_after_days` is not enough to refuse anything as old. Each refusal is
  counted by reason and the phone says so. What is already stored is kept.
- A route that has said nothing for long is closed by the engine. Removing a person closes their open ones. Removing
  `tracking` from the screen, or removing the screen, turns its tracking off: it closes the open routes and phones stop
  offering it.
- The date the person accepted is kept in the engine, and the owner sees it.
- On every point the engine stamps the person (the account that uploaded the batch, not whoever the phone says) and
  keeps the capture time the point carries, never accepting one from the future.
- Seeing the routes (where each person is, the route of a day, that of a job on its form) is done on the phone. The
  computer lists the points as records.

**The `own` per-record rule.** Someone with an `"own"` per-record rule on this screen (`people.md`) sees only their own
points and routes; the owner and `admins` see all of them. If field people should not see each other, give that group
`view: "own"` on the screen.
