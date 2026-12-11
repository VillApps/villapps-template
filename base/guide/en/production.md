# Production: when the app does not follow the folder

An app is **in works** (the engine follows the folder; everything you save shows) or **in production** (it runs from a
photo of `app/`, `base/` and the built page, and nothing you change in the folder has effect).

Before building, ask the engine's tool `production`:

```text
{ "action": "status" }
```

- `mode` is `works` or `production`. In production, `differs` lists the files of the folder that are not what runs: your
  edits are there, waiting, and lost for nobody. **Do not say a change is done**: say the app is in production and that it
  shows when the owner goes back to works.
- Capturing, loads, exports, notices, approved actions with code, permissions and people go on as always. Loads and
  sources run as the photo has them; only the files of `app/data/` are the folder's (they are data), except those an
  action lists in `asks.files`, which are the photo's.

## Closing the works

When the person asks to put the app in production:

```sh
npm run check
npm run build
```

```text
{ "action": "close" }
```

It is one step. It is refused with its rule when the page is not built (`production_needs_page`), a file has errors
(`production_has_errors`) or a change waits for the person (`production_pending_changes`).

## Going back to works

Only when the person asks for it, and in two calls. The first only says what would change; the second carries the exact
name of the app and leaves a request:

```text
{ "action": "reopen" }
{ "action": "reopen", "confirm": "My app", "note": "To add the field the store asked for." }
```

**You cannot confirm it.** The owner does, on the engine's production screen (the mode, at the foot of the menu). Until then
the app stays in production. When it goes back, what adds or widens applies, what removes data waits for its own
confirmation (`data-loss.md`), and the app says the AI asked for it. To put a newer version in production: go back, check
it, close again.
