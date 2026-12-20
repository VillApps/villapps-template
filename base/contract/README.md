# VillApps engine contract, v1

The boundary between the VillApps engine (closed, compiled) and everything that talks to it: the app template,
the engine's own window and screens, AI clients over MCP, the command line and tests. The engine implements
this contract; the template and AIs build against it. If the engine and this folder disagree, the engine is wrong.

## What is normative

| File | Fixes |
|---|---|
| `openapi.yaml` | Every route of the local API under `/v1`, request and response bodies, the single error shape with its closed list of codes, the change-stream events, who may call each operation (`x-villapps-audience`: `person-trusted`, `person`, `ai`, `test`), the rules for the engine's own screens, and the atom lifecycle (valid, last valid, unavailable, dormant grants, pending changes). Operations marked `x-villapps-stability: internal` (today, the one-time import) are outside the v1 guarantee. |
| `people.yaml` | Added within v1 (people): the routes of the account, the network door, AI clients, remote engines, and of each app's groups (and, added within v1, each group's access rule, capability `group-access`), people, invitations, sharing, network sessions, devices and published page, with their parameters and schemas. `openapi.yaml` points at them with `$ref` (paths listed under the comment "Added within v1"), so one bundled description holds everything. Each of these operations names the capability that announces it (`x-villapps-capability`). Added within v1 (capability `people-ai`): each person's own AI acting as that person's group, under the AI's ceiling, in an app of another owner (`/v1/remotes/{remote}/apps/{app}/{path}`, header `VillApps-Via: person_ai`), the owner's switch per app (`/v1/apps/{app}/sharing/people-ai`, with exceptions) and the person's per app of another owner (`/v1/remotes/{remote}/ai`), both `prepare`, class `authority`. |
| `server.yaml` | Added within v1 (server mode and instances): linking an engine by a one-time code (`/v1/link`, `/v1/account/link-codes/approve`), remote administration on the network door (`/v1/admin/...`, authority `admin_device`, entry `/v1/network/admin-enrollments` and `/admin-sessions`), "My servers" on the owner's engine (`/v1/servers`, and the people of a server's apps by `/v1/servers/{server}/apps/{app}/{path}`), system photos and instances (`/v1/admin/systems/...`, `schemas/system-manifest.schema.json`), the connector's `admin_tools` in `mcp-tools.json`, `mode`, `unavailable`, `halted` in `GET /v1`, and removing an app of a server from "My servers" (`/v1/admin/apps/{app}/removal`, `can_remove` and `removing` in `AdminApp`, the action `check_removal` of the connector's `servers`), and the copies those removals saved (`/v1/admin/copies`, `/v1/admin/copies/{copy}/open`, `copy` in `VillaOpening` of `villa.yaml`, `/v1/servers/{server}/villa/open/unlock`, the actions `copies` and `open_copy` of `servers`), the rows of kind `superadmin` (`Server.kind`, capability `superadmin`) and the accesses of that other VillApps through them (`/v1/servers/{server}/accesses`, `/v1/servers/{server}/accesses/{access}`, `…/withdraw`, `/v1/servers/{server}/access-requests/{request}/decline`; `confirmPendingChange` forwarded among the app routes) and building in a server's project as a work copy (`/v1/servers/{server}/projects/{app}/bring`, `/v1/servers/{server}/projects/publish`, `expected` in `confirmVilla` of `villa.yaml`; capability `server-projects`). Referenced from `openapi.yaml` like `people.yaml`; each operation names its `x-villapps-capability` (`link-code`, `admin`, `systems`, `test-admin`; `server-mode` for what `GET /v1` reports). |
| `ai-steps.yaml` | Added within v1 (an AI embedded in an algorithm): running an AI step (`POST /v1/apps/{app}/ai-steps/{step}/runs`, audiences `person`, `ai`, `test`), the owner's choice of the AI that resolves steps on this engine and the AIs of this machine (`/v1/ai-steps/settings`, `/v1/ai-steps/clients`), each app's limits (`/v1/apps/{app}/ai-steps/settings`), the app's steps and the owner's rule of each one (`/v1/apps/{app}/ai-steps`, `/v1/apps/{app}/ai-steps/{step}/criterion`) and, in test mode, a fake AI with fixed answers (`/v1/test/ai-steps/fake`). Referenced from `openapi.yaml` like `people.yaml`; capabilities `ai-steps` and `test-ai-steps`. The atom is `schemas/ai-step.schema.json`; each run goes to the audit log (`AuditEntry.action` `ai_step`). |
| `functions.yaml` | Added within v1 (actions with code): the app's actions with code with their state, fingerprint and what the engine derived they ask for, apart from the AI's texts (`GET /v1/apps/{app}/functions`), and the owner's approval of one fingerprint and its revocation (`POST …/functions/{function}/approve`, `/revoke`; audiences `person-trusted` and `test`, authority `owner` and `admin_device`, never the AI or the app page), and its runs in the sandboxed runner (`POST …/functions/{function}/runs`, `GET …/runs`, `GET …/runs/{run}`, `POST …/runs/{run}/cancel`; audiences `person`, `ai` and `test`, authority `ai` and `group` with the grant `function:<id>`, like `runAiStep`). Referenced from `openapi.yaml` like `people.yaml`; capability `functions`. The atom is `schemas/function.schema.json`; a `tool` may run a function instead of a query. |
| `app-state.yaml` | Added within v1: what belongs to the owner of an app and lives in its database. Screen pieces, layout, home page, brand and languages (capabilities `screen-pieces` and `languages-6`): the layout in force of a screen, resolved, and the owner's (`GET`, `PUT`, `DELETE …/screens/{screen}/layout`; the owner's wins over the file's and is never the AI's), the home page with what is pending for the caller (`GET …/home`), the brand and its logo (`…/brand`, `…/brand/logo`; the owner's, on an engine screen) and how the six languages are negotiated; the keys are in `schemas/screen.schema.json`, `menu.schema.json` (`home`) and `app.schema.json` (`brand`), and the list parameters `near`, `detail` and `today` in `listRecords`. Production (capability `production`): its mode, its photo and the request of the AI to go back to works (`…/production/...`). Referenced from `openapi.yaml` like `people.yaml`. |
| `map.yaml` | Added within v1: the background of the map of a location field (capability `map`): the one in force for this person (`GET …/map`), accepting its provider (`POST …/map/accept`) and the owner's settings on an engine screen (`…/map/settings`, `…/map/check`). Never for the AI. |
| `switches.yaml` | Added within v1: the owner's device switches per capture screen (capability `switches`): the pieces the engine derives from what each screen declares and their state (`GET …/switches`, with `ETag`; also for a phone) and changing them on an engine screen (`PUT …/switches`). Never for the AI. |
| `app-details.yaml` | Added within v1: the details of one of the owner's apps (`GET /v1/apps/{app}/details`) and telling the engine that its folder moved (`PUT /v1/apps/{app}/folder`) and changing its id (`GET` and `PUT /v1/apps/{app}/id`, all or nothing) and removing it with a copy or without (`GET` and `POST /v1/apps/{app}/removal`); audience `person-trusted`, authority `owner`, also from the home screen. The engine follows the folder and never moves it; `folder_missing` in `App`. Never for the AI. Capability `app-details`. |
| `trash.yaml` | Added within v1: the trash (capability `trash`): what the owner confirmed removing and is still kept 30 days (`GET …/trash`) and restoring it once the app declares it again (`POST …/trash/{change}/restore`, only the person). The AI lists it without counts and without what it is denied. |
| `business.yaml` | Added within v1: "My business" (capability `business-control`), the acts of the business owner on the account server, asked through the engine's own machine session: the account's systems, closing and reopening the business, blocking and unblocking an account or a computer in all of them (`GET /v1/business`, `POST /v1/business/blocks`, `DELETE /v1/business/blocks/{block}`, `PUT /v1/business/closed`). Only an engine screen of the owner's own engine; never the AI, an app page or the network door. Also fixes the fields `business_owner` and `business_blocked` that the people, computers and who-is-connected screens read. Referenced from `openapi.yaml` like `trash.yaml`. |
| `tracking.yaml` | Added within v1: tracking routes (capability `tracking`). The declaration `tracking` of a capture screen (`schemas/screen.schema.json`) and what it seals, uploading a route from a phone (`POST …/tracking/routes/{route}/points`), reading it (`GET …/tracking`, `…/tracking/{screen}/people`, `…/tracking/{screen}/line`) and the owner's yes to the declared period (`PUT …/tracking/{screen}/retention`, an engine screen). Never for the AI. |
| `blueprint.yaml` | Added within v1: the blueprint of the app, «Tu proyecto» (capability `blueprint`). What the AI reads to pick the project up (`GET …/blueprint/summary`, `…/blueprint/view`, `…/blueprint/history`) and notes in batches that are all or nothing (`POST …/blueprint/batches`); what the owner sees (`GET …/blueprint`) and corrects (`POST …/blueprint/corrections`), on an engine screen. The AI never writes a correction or a position of the owner. Schemas in `schemas/blueprint/*.json`. |
| `undo.yaml` | Added within v1: the calls of the AI and undoing them (capability `undo`): each audit entry names its call (`AuditEntry.call`, `undoes`), the log of the AI's calls (`GET …/ai-calls`), the plan of an undo, the AI's request with a seal (`…/undo-requests`, two calls) and the owner's yes (`person-trusted`, authority `owner`, never the AI or the app page), with the nine reasons not to undo as rules; and the AI with the person (capability `ai-with-person`): proposals that only the person saves (`…/proposals`, header `VillApps-Proposal` on the record writes), taking the person's window to a screen (`…/show`), reading what is on screen and, while the person allows it on this machine (`/v1/window-image`), its image (`…/see`), and the window's side of it (`…/window/commands`, `…/window/images/{command}`). Referenced from `openapi.yaml` like `people.yaml`. The connector's `capture` gains `propose`, `show`, `see`, `log` and `undo`, and `production_tools` in `mcp-tools.json` the tool `production` (`app-state.yaml`). |
| `files.yaml` | Added within v1: the files of a record (capability `files`), fields of type `file`, `photo`, `video`, `audio` and `scan`: uploading by parts of 1 MiB apart from the record (`POST …/uploads`, `PUT …/uploads/{upload}/parts/{part}`, `GET`, `POST …/close` and `DELETE …/uploads/{upload}`; only the person, never the `ai` audience), how a record names its uploads and reads its files, reading by ranges and thumbnails (`GET …/files/{file}`, `…/thumbnail`), the reduced image for the AI (`GET …/records/{record}/fields/{field}/image`), the limits by type and the rules. |
| `devices.yaml` | Added within v1: reading or listening to the Bluetooth or serial device that a field declares (capability `devices`; `POST …/read` and `GET …/listen` under `/v1/devices/apps/{app}/screens/{screen}/fields/{field}`, and `POST /v1/devices/location` for a Mac), served only by the window door of the machine where the person is, never to the AI nor over the network; on a guest's machine its own engine answers. |
| `license.yaml` | Added within v1 (systems with a license): the license of an instance (`GET /v1/apps/{app}/license`, also in `AppStatus.license`), its activation by a code (`POST …/license/activate`; owner and `admin_device`), refreshing it and its seats (`POST …/license/refresh`, `PUT …/license/seats`; also `admins`), never the AI nor the app page; the registration card of an installed version (`GET /v1/admin/systems/{system}/versions/{version}/registration`; the owner's, never the AI's); the own layer of an instance (`/v1/apps/{app}/own-layer`, the owner's act); and, only on an engine compiled with `license-test`, the test license and clock (`/v1/test/apps/{app}/license`, `/v1/test/license-clock`). Its header fixes what the ceiling refuses and with which rule. Referenced from `openapi.yaml` like `people.yaml`; capabilities `license`, `own-layer` and `test-license`. `schemas/license.schema.json` is the signed envelope and its descriptor; `fixtures/license/vector.json` a signed example with the public test keys, and `vector_control.json` the same with the business owner's `control` (capability `business-control`). |
| `live.yaml` | Added within v1 (live capture): what the AI asks a person to capture now in a field (`GET` and `POST /v1/apps/{app}/live-requests`; only the `ai` audience asks), whom it may ask (`GET …/live-requests/targets`, also only the `ai` audience), and the person taking, releasing, declining or ending it (`POST …/live-requests/{id}/take`, `/release`, `/decline`, `/expire`; audiences `person` and `person-trusted`), with the header `VillApps-Live-Request` on the four record writes that ends it in the same save. Its header fixes states, times, caps, the notice and the audit entries. Referenced from `openapi.yaml` like `people.yaml`; capability `live-capture`. The connector's `capture` gains `request` and `targets`. |
| `exports.yaml` | Added within v1 (exporting): every row a person sees in a list (`POST /v1/apps/{app}/screens/{screen}/export`) or in a query of a screen with its own view (`POST …/queries/{query}/export`) as one CSV or XLSX file, and whether they may (`GET …/screens/{screen}/export`, also asked by the window before printing), and the window's word that it is about to print (`POST …/screens/{screen}/window-prints`). Audience `person` and, added within v1, a phone of `person-trusted` for the list (never an engine screen): the AI has no way to export. Capability `exports`. |
| `loads.yaml` | Added within v1 (loads): the app's loads of Excel and CSV files, sending a file, the preview, the runs with their rejected rows, the settings of this machine, and the person's confirmation or cancel on an engine screen (`POST …/loads/{load}/runs/{run}/confirm`, `/cancel`; audiences `person-trusted` and `test`). Capability `loads`. The atom is `schemas/load.schema.json`. |
| `sources.yaml` | Added within v1 (external sources): the app's sources with their state, and connecting, trusting a certificate, testing and disconnecting one (only the owner or their admin device; the AI reads the list). Capability `sources`. The atom is `schemas/source.schema.json`; a query names it in `source`. |
| `entries.yaml` | Added within v1 (entries from the internet): the app's entries with their links (`GET /v1/apps/{app}/entries`, the owner), the ones a caller may make a link for (`GET …/entries/available`), the links of one (`GET` and `POST …/entries/{entry}/links`) and their revocation (`DELETE /v1/apps/{app}/entry-links/{link}`; audiences `person`, `person-trusted` and `test`, authority `owner`, `admins` and `group` with the grant `entry:<id>` and the write itself; a link is bound to what it was made for, and the engine revokes one that no longer holds; one the license has paused says why and what waits, `paused`, `waiting` and `waiting_since`, added within v1), and a hook's signing secret (`PUT` and `DELETE …/entries/{entry}/secret`, `owner` and `admin_device`). Never the AI. Referenced from `openapi.yaml` like `people.yaml`; capability `entries`. The atom is `schemas/entry.schema.json`. |
| `keeping.yaml` | Added within v1 (records that cannot be altered): frozen, retired and overdue records and their purge (`GET /v1/apps/{app}/keeping/records`, `POST …/keeping/purge`; audience `person-trusted`, authority `owner`), prints (`POST …/screens/{screen}/prints`; audience `person` and, added within v1, a phone of `person-trusted`; never the AI), the audit chain (`GET …/audit/chain`, `POST …/audit/verify`) and the way out of a locked store (`POST /v1/store/retry`, `/v1/store/start-over`), with `store` in `GET /v1` and `keeping` next to a record. Referenced from `openapi.yaml` like `people.yaml`; capabilities `keeping`, `audit-chain` and `sealed-store`. |
| `approvals.yaml` | Added within v1 (capability `approvals`): the owner's approvals. The AI prepares an operation whose path is `prepare` (`POST /v1/approvals`, `prepareAct`, only the `ai` audience); the engine validates it, keeps it without its secrets and lists it with a summary and a fingerprint (`GET /v1/approvals`, `…/{approval}`, with `wait`); only the owner approves or rejects it (`…/approve`, `…/reject`; on an engine screen or the owner's phone), and the engine runs it as the owner through its router. The AI withdraws its own (`…/withdraw`). The families of proposals that already existed enter the same list. Also the owner's phone registration for the notices of the machine (`/v1/notice-phone`). `AuditEntry.actor.approval` and the actions `act_*`. Added within v1: `idempotency_key` in `prepareAct`, `remember` in `approveApproval` (an automatic approval left from the same yes; never from the phone), and `delegation`, `delegation_skipped` and `decided_by` `delegation` or `task` on each item. |
| `delegations.yaml` | Added within v1 (capability `delegations`): the owner's automatic approvals. Each one is tied to one registered AI client and lists by name the operations it approves by itself, in one app or in all (`/v1/delegations`; pausing and resuming all or one; revoking, which says the actions with code it had approved). Never an operation with a class, a `decide` one, its own or those of `ai-tasks`; `approveFunction` only within what the group `ai` has. Also the AI client asked by the AI and approved by the owner (`/v1/ai-client-requests`), whose credential only the connector claims, once, with its nonce. Every write is the owner's: the AI only prepares it (`x-villapps-ai` `prepare`, class `authority`). |
| `feed.yaml` | Added within v1 (capability `feed`): what changed since the AI last asked (`GET /v1/feed`, `listChanges`), with an opaque cursor and `wait` up to 25 seconds; ids, never values; `resync` names the apps to read again. Only the `ai` audience. |
| `ai-tasks.yaml`, `schemas/ai-task.schema.json` | Added within v1 (capability `ai-tasks`): the AI's tasks, which the engine starts in the background when their trigger fires (`every`, `on`, `entries`) and which can only do what their scope names (`reads`, `writes`, `runs`, `notifies`, `applies`). Creating, changing, pausing, resuming and deleting are the owner's (`prepare`, class `authority`); listing, one task and its runs (`/v1/ai-tasks/{task}/runs`) are seen. A run sends `VillApps-Task-Ticket` and the audit names its task (`AuditEntry.actor.task`). |
| `accesses.yaml`, `schemas/access.schema.json` | Added within v1 (capability `accesses`): accesses between VillApps. An account asks a contact for access (`POST /v1/access-requests`, by the messages between engines); the owner grants it with a reach (`POST /v1/accesses`: everything, or projects each with a breadth of pieces or the whole project, times view, create, edit, delete and export), changes it (`PUT /v1/accesses/{access}`, `If-Match`) or withdraws it (`POST …/withdraw`), or declines the request; whoever receives an access not asked for accepts it first (`POST /v1/received-accesses/{received}/accept`). The AI prepares them (granting, changing, withdrawing and accepting with class `authority`). Each access is a person of a group `acceso_<id>` (`Group.kind: access`) in every project it reaches, and enters per project with `enrollAccess` on the network door. `GET /v1/accesses` lists only this engine's own connections. Added within v1 (capability `superadmin`): an access may be a superadministrator (`superadmin` and `confirm` in grantAccess and changeAccess; only the owner on an engine screen of this computer), who also administers that VillApps through an admin session (server.yaml) within a closed list, and is seen by whoever receives it as a row of kind `superadmin` in "My servers". |
| `screens.yaml` | Added within v1 (capability `engine-screens`): the engine's own screens before the AI. What screen the person has open and what it says, by the marks the screens put (`GET /v1/engine-screens/view`), the registry of destinations (`GET /v1/engine-screens`) and taking the person there (`POST /v1/engine-screens/go`), never over unsaved changes; and the screen's side (`…/commands`, `…/commands/{command}`, only the window). The AI never clicks on them. |
| `state.yaml` | Added within v1 (capability `engine-state`): the state of VillApps on this machine in one call (`GET /v1/engine-state`): account, version and update, servers, `.villa` waiting, plan and last backup, phones, and each app with what it granted to the AI. Never a secret. |
| `ai-window.yaml` | Added within v1 (capabilities `ai-window` and `app-tests`; never in server mode): the AI's own window, `villapps-window --ai`, always in the background and never the person's. Opening it on a page of an app or on an engine screen (`POST /v1/ai-windows`), ordering it (`POST …/{window}/orders`: `go`, `see`, `click`, `type`, `choose`, `scroll`, `dialog`, `file`, `plan`, `errors`, `image`, `size`), closing and listing; and the window's side (`…/attach`, `…/orders/{order}`). Its session is marked `ai_window`: the engine applies the AI's path (`x-villapps-ai`) to every operation it calls, and audits its writes with `via: ai_window`. With `app-tests`: testing the whole app and its runs (`/v1/apps/{app}/tests`), the phone size and opening the window as another person. |
| `schemas/ai-path.schema.json` | Added within v1: `x-villapps-ai`, the AI's path to an operation (`do`, `see`, `prepare`, `decide`, `closed`, `none`), its class (`money`, `secret`, `irreversible`, `authority`) and what never reaches the AI. Every operation of a file that declares it in any operation declares it; the engine's tests check the rules the schema cannot express. |
| `schemas/*.schema.json` | One JSON Schema (2020-12) per atom class (`app`, `screen`, `query`, `menu`, `tool`, `field-type` and, added within v1, `ai-step`, `function`, `load`, `source` and `entry`) plus `common.schema.json`: identifiers, aliases, localized text, field rules, filters, `suggested_grants`, groups (`owner`, `ai` and `admins` reserved) and account ids. Also `row-rule.schema.json` (which rows of a screen a group sees and edits), `invitation.schema.json` (what the invitation text carries) and `license.schema.json` (a license and its envelope). |
| `schemas/load.schema.json`, `schemas/source.schema.json` | Added within v1 (data in and out). `load` (`app/loads/<name>/load.json`, capability `loads`): how an Excel or CSV file is read into one capture screen; what the owner corrects about how it is read is kept by the engine and not by the file. `source` (`app/sources/<name>/source.json`, capability `sources`): an external PostgreSQL database read live and read-only, that only the owner connects; a `query` names it in `source`. Both are granted per atom (`load:<id>`, `source:<id>`); running a query with a source needs both. With them comes the action `export` (`action:<screen>.export`, capability `exports`), apart from `view` and never brought by granting the app or the screen, and `exports` of a custom screen. |
| `schemas/manifest.schema.json` | `base/manifest.json`: the version of the template's base and the SHA-256 of each file under `base/`, which `villapps-engine check` compares with the disk. Not an atom: the engine does not read it to serve the app. |
| `mcp-tools.json` | The four engine MCP tools (`atoms`, `read`, `capture`, `guide`), their input schemas, results and limits, and the rule that turns each `tool` atom into one more MCP tool. Added within v1: the tools of an app take `app` as an argument (the bridge's `--app`, when given, is its default), and `engine_tools` (`state`, `screens`, `run`, `approvals`, `operate`, `window`, `tests`, `changes`, `tasks` and `connect`), each listed when the engine announces its capability; `person_ai: true` marks the tool through which a person's own AI reaches an app of another owner (`people-ai`). |
| `fixtures/field-values.json` | Added within v1: a value case of every base field type, with what reading it gives back or the rule that refuses it. The engine's test and the phone's read the same file. |
| `conformance/` | The format of a conformance case (`case.schema.json`), the cases (`cases/*.json`) and a runner for them (`run.mjs`, with `lib.mjs` and its own tests in `run.test.mjs`; Node, no dependencies). See below. |

Not normative: `examples/` (they exist to test the schemas) and descriptions marked as examples.

Rules the schemas cannot express (an id that matches its file path, a relation target that exists, a pattern
that compiles, totals on numeric fields only, a single read-only SQL statement, a table owned by one screen, a
type change that does not narrow) are engine checks; each is named
by the `rule` it reports, listed in `openapi.yaml` under `ErrorDetail.rule`.

## Versioning: add-only within v1

- Paths carry the major version (`/v1/...`). `GET /v1` reports the minor version, the engine version, the
  capabilities and the limits. An app states the minimum minor it needs in `app/app.json` (`api_version`).
- Within v1 the contract only grows: new routes, new optional request fields, new response fields, new error
  codes and rules, new enum values in responses, new optional atom keys, new atom classes. Nothing is renamed,
  removed, narrowed or made required.
- Clients ignore response fields they do not know and handle an unknown error code by its HTTP status.
- Anything else is a breaking change and goes to `v2/`, with a migration note written for AIs. The engine serves
  the current major and the previous one.
- This is v1.0, the contract of the first engine release: `openapi.yaml` `info.version` is `1.0.0` and `GET /v1`
  reports `api.major` 1 and `api.minor` 0. Every later change bumps the minor in both.

## Conventions

- Keys, route segments, class names, type names and tool names are English. Names the user chooses (tables,
  fields, screens) are the user's, in any language, written `[a-z][a-z0-9_]*`.
- Atom ids are `<origin>.<name>` (`app.tareas`); full references are `<class>:<id>`
  (`field:app.tareas.descripcion`, `action:app.tareas.delete`). The app id is a plain name.
- Texts the person sees are a string or a map by language; a missing language falls back to the app language.
- Permissions live only in the engine. Files may suggest (`suggested_grants`), never grant.
- Who acts with what: the engine screens (`person-trusted`) are the only place with the owner's full rights; the
  app page (`person`) and everything on the control channel (`ai`) act with the grants of the `ai` group and
  never more. A window session is bound to one app and one origin.
- Three doors (added within v1): the control channel (the AI), the window door (the owner's machine) and the
  network door (people of the app, from other machines, over TLS, only when the owner turned sharing on). The
  network door uses the same audiences: `VillApps-Via: app_page` is `person`, `engine_screen` is `person-trusted`,
  and the three entry routes (`/v1/network/host`, `/enrollments`, `/sessions`) are the `network` audience.
- The AI's path (added within v1): an operation of a file that declares `x-villapps-ai` says how the AI
  of the customer reaches it (`schemas/ai-path.schema.json`). It does not change the audiences: a `prepare` operation
  stays the owner's, and the AI reaches it only through the approvals (`approvals.yaml`).
- Authority (added within v1): every operation lists who may perform it in `x-villapps-authority` (`owner`,
  `admins`, `group`, `ai`, `anyone`). Audience says through which door and way in; authority says which person.
  The network door denies by default: an operation whose authority lists none of `admins`, `group` or `anyone`
  answers `403 audience_denied`, rule `owner_only`, before its route runs. A guest's app page acts with its
  group's grants cut by the `ai` group's; its engine screens act with its group's grants.
- People and groups (added within v1): the owner's group (`owner`), the AI's (`ai`) and `admins` are reserved;
  the owner creates any other group for an app, each with its grants and its row rules. A person is in one group
  per app. Every new refusal names its `rule` (listed in `ErrorDetail.rule`); no new error code was added.

## Conformance cases

A conformance case is data, not code: it says what the engine must do, through its API only, and a runner in any
language replays it against an engine started with `--test-mode`. `conformance/case.schema.json` fixes the format:

- `given`: one or more apps, each with its files (atoms, and text files such as `.sql`), the grants of the `ai`
  group chosen at approval and the records loaded before the steps (ids kept).
- `steps`, in order: a **call** (`when`: audience, optional `session_app`, method, path, body; `then`: status or
  accepted statuses, error code, a rule some error detail must carry, and what must be `present` or `absent`, by
  JSON Pointer, by array element or as raw text), or a **change** to one file of an app folder, after which the
  runner waits for the engine to reload.

Added within v1 (people), all optional, so the earlier cases are unchanged:

- `requires`: engine capabilities the case needs. A runner skips a case (and reports it as skipped, not passed)
  when `GET /v1` does not announce all of them.
- `given.account`: a test account linked to the owner (`PUT /v1/test/account`) before the apps are registered.
- `given.apps[].groups` (with their grants and row rules) and `given.apps[].people` (by account id, test mode).
- `when.audience` `network`, `when.as` (call as a person of the app: a test session acting as that person through
  the network door) and `when.fresh_session` (a new session for this call, e.g. after the last one was cut).
- `then.save` (name → JSON Pointer) and `{{name}}` in a later `when.path`, header value or body string.

Added within v1 (actions with code): `then.within_seconds`, for what the engine does by itself after
answering (an action run started by a saved change): the runner repeats the call until it matches or the time
passes. The `functions.on_change_*` cases cover each write path that records its change.

Added within v1 (licenses), all optional: `given.apps[].instance` (the runner packs the files as the photo
of a system, installs it and creates the instance, whose id the steps use), `given.apps[].own_files` (its own layer,
which a change step edits by paths `own/…`), and the steps `license` (a descriptor the runner completes with what it
knows of the instance and the engine, signs with the test keys of `fixtures/license` and gives to the instance) and
`clock` (the machine clock licenses read). The `license.*` cases with those steps need `test-license`.

Cases are part of the product and are versioned with the contract: they are what later says "your copy is still
compatible". The first cases cover permissions and sessions (`cases/`); more are added with each engine piece:
`people.*` and `network.*` cover people and the network door (what needs a second machine or the account server
is said in each case's description).

### Running the cases

`conformance/run.mjs` replays the cases against an engine binary. It starts one engine per case with `--test-mode`,
in a temporary folder of its own and with no window, and stops it afterwards; it never touches the engine's
default folder.

```sh
node conformance/run.mjs --engine <path to villapps-engine> [--allow-missing a,b,...] [--only <id prefix>] [--verbose]
node conformance/run.mjs --dry-run [--capabilities a,b,...]
node --test conformance/run.test.mjs
```

It prints one line per step, then how many cases pass and, by name, every case it skipped with the capabilities
the engine does not announce. A skipped case is never counted as passed, and a skip is accepted only when it was
declared: `--allow-missing` (repeated, or with commas) names the capabilities the caller knows this engine does not
have. A case skipped for any other capability is listed apart and makes the run fail, so an engine that stops
announcing something (or announces nothing) does not pass by running fewer cases. A name no case requires is taken
for a typo: the runner stops with exit code 2 and names it; one the engine does announce is harmless.

A delivered desktop engine is run with `--allow-missing test-license,server-mode`, and skips these nine cases:

- eight need `test-license`, which only an engine compiled for tests announces (`license.yaml`): they use the
  `license` and `clock` steps. `license.born_not_activated_and_read_only`, `license.entries_are_listed_when_expired`,
  `license.expired_is_read_only_but_for_what_is_allowed`, `license.grace_warns_and_a_paid_license_brings_it_back`,
  `license.mismatch_lifts_and_replaces_nothing`, `license.outside_the_plan_is_neither_offered_nor_written`,
  `license.the_own_layer_adds_and_redefines_nothing` and `license.without_a_seat_one_only_reads`. The other two
  `license.*` cases run on any engine;
- one needs `server-mode`, which only an engine running as a system service announces:
  `server.engine_reports_its_mode`.

The exit code is 0 when at least one case ran, everything that ran passes and every skipped case was declared; 1 when
something fails or a case was skipped without being declared; 2 when the runner could not run or no case ran.
`--dry-run` starts no engine: it reads and checks every case and says which would run with the given capabilities (by
default, those of v1.0); there a skip is not a failure, and the exit code is 1 only when a case is malformed.

## Built and not built yet

`openapi.yaml` and `people.yaml` describe the whole of v1, including routes an engine may not serve yet. An
operation in `people.yaml` is served only by an engine that announces its `x-villapps-capability` in
`GET /v1` `capabilities`; before that it answers `501 not_implemented`. The cases that use those operations
carry the same capabilities in `requires`, so a runner skips them on an engine that does not announce them.
The engine's own test compares the operations, audiences and components it
generates with `openapi.yaml`; the operations reached through `./people.yaml#` refs join that comparison when
the engine serves them.

## How the contract is checked

Before a contract change is accepted, a validator in the engine's repository checks that: `openapi.yaml` lints with
no errors or warnings under Redocly's recommended rules; every schema compiles with Ajv in strict draft 2020-12
mode; every valid example passes and every invalid example fails at the path and keyword listed in
`examples/expected-failures.json`; the license fixture is valid and signed by its test keys; every MCP input and
result schema compiles; and every conformance case follows `case.schema.json`, its atom files are valid against
their schemas, and each call names an operation of `openapi.yaml`, an audience allowed on it and a known error code.

## Where the template keeps its copy

The open template ships this contract whole, split by who reads each part:

| Here | In the template |
|---|---|
| `*.yaml` | `base/sdk/` |
| `schemas/` of the atom classes an app declares, with `common`, `row-rule`, `invitation` and `manifest` | `base/schemas/` |
| the other `schemas/` | `base/sdk/schemas/` |
| `README.md`, `mcp-tools.json`, `conformance/`, `examples/`, `fixtures/` | `base/contract/` |

The runner finds the cases next to itself and the license fixture in `../fixtures/`, so it runs the same from
either place.
