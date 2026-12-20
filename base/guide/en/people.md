# People, groups and who is using the page

The person who owns the machine can let other people use an app over the local network or the internet. Everything on
this page is enforced by the engine, never by the page or by the files of `app/`; the page can read it and ask the
engine to open the screen where the person decides.

## Account, people and groups

- **Account.** A person needs an account only to add people and to share. Groups, grants and row rules work without
  one. The account screen is the engine's own (`useOpenPanel()('account')`); an AI never creates, links or signs in
  an account, and never sees a password or a code.
- **Every person belongs to one group of the app.** Three groups are reserved: `owner` (the person who owns the
  machine; always everything), `ai` (everything that reaches the engine through the AI connector; it is also the
  ceiling of every app page) and `admins` (people who administer people, groups and grants and see and change every
  record, but never anything about the owner, the machine or the AI). Any other group is created by the owner or an
  admin (`^[a-z][a-z0-9_]{0,40}$`, plus a free label) and gets its grants in the engine's permissions screen, in the
  same shape as the AI's: grant the container, deny by exception (`permissions.md`). A group with people cannot be
  deleted; moving a person to another group or removing them cuts their open sessions at once.
- **The page of a guest never does more than your AI.** What a guest's page may do is their group's grants **cut by
  the AI's**: if the owner denied the AI a field, the guest's page cannot read or write it, whatever their group has.
  The rest of what the group may do, the person does in the engine's own screens (full record, people, permissions),
  which call the host with the guest's own rights.
- The page may ask the engine to open its screens for this: `account`, `people` (with `focus`, a group or a person's
  account) and `sharing`, with `<PanelButton>` or `useOpenPanel()` as in `permissions.md`.

## Who is using the page

`client.me(appId)` (the engine client that `useEngine()` gives a view) answers `GET /v1/apps/{app}/me`:

```text
const { client, appId } = useEngine()
const me = await client.me(appId)
// me.group           'owner' | 'ai' | 'admins' | a group the person created
// me.person          { account, name } or null (the owner without an account, or the AI)
// me.client          { name, registered } for an AI on the connector, else null
// me.door            'local' (this machine) | 'network' (a guest, over the local network or the internet)
// me.via             'app_page' | 'engine_screen' | 'control_channel' | 'companion' (a phone)
// me.account_linked  whether this machine has an account linked
```

Use it to greet the person or to hide what their group cannot do; the engine still refuses what it should (`403
permission_denied`). Nothing secret is ever returned. The types are `Me`, `PersonRef` and `ClientRef` from
`@villapps/base`.

## Row rules

A group may see and change only some records of a capture screen. Row rules are not in the app files: they travel
with the group's grants (`PUT /v1/apps/{app}/grants?group=<group>`, key `row_rules`) and the database enforces them,
so a query, the page and the AI connector all get the same rows.

- A rule is `{ screen, view?, edit? }`. Each scope is `"all"`, `"own"` (the records that person created) or
  `{ field, values: [...], own? }` (the records whose choice or single-relation field holds one of 1 to 200 values,
  plus their own when `own` is true).
- `edit` is never wider than `view` (`row_rule_edit_wider_than_view`); a screen without a rule is every record.
  `owner`, `admins` and `ai` have no row rules.
- A refused write says `row_rule_denied`. A rule that names a missing field or an invalid value is rejected with its
  rule (`row_rule_unknown_field`, `row_rule_field_type`, `row_rule_value_unknown`, …).
- Schema: `base/schemas/row-rule.schema.json`.

## Invitations

Adding a person to a group produces an invitation that the **person** gives to the invited one; the AI never receives
or sends it (`invitation_person_only`). An AI may only *propose* one (`POST /v1/apps/{app}/invitation-proposals`); the
owner or an admin approves or rejects it on the engine's screen. What an invitation carries is described in
`base/schemas/invitation.schema.json`: the addresses, the port and the fingerprint go together, only when the app is
shared on the local network as it is issued; an invitation without them is for an app shared only on the internet,
and the guest's engine reaches the host by its installation key. It is the same text whether it is pasted or arrives
inside a message between engines.

## Sharing on the internet

Sharing an app on the internet is a switch apart from the local network one, and only the owner turns it on, on the
engine's sharing screen (`sharing`). An AI cannot turn it on or off: it only *proposes* it, with an optional note
(`POST /v1/apps/{app}/sharing/internet/proposals`, or the connector's `internet` tool when the engine announces it),
and the owner confirms or rejects it on that screen. It needs what the local network needs (an account and a published
page, `publish.md`) and the account service allowing it in the plan.

The app does not change for this: a guest who arrives over the internet sees the same published page, with their
group's grants cut by the AI's, and their page talks to their own engine just as over the local network. If the owner
turns it off, the engine cuts the guests who came in over the internet and refuses what they ask afterwards (`403
permission_denied`, rule `internet_sharing_off`; the local network off is `sharing_off`). The page shows the engine's
message like any other refusal; do not assume the guest is on your network.

## Activity

The Activity view of the base (and `useAudit({ group, person, client, screen })`) says who did each thing: the person by
name, the group, the door (this machine or the network one, through which a guest comes in) and, for an AI, the client's
name and whether it is registered. Someone refused for permission is also recorded (`denied`, with the rule, never the
values).

For guests to see your own screens, publish the page (`publish.md`).

## More

- `people-access.md` — a group's access rule: from where and when its people enter, who sets it and what a refusal
  says.
- `people-ai.md` — the invited people's own AI in another owner's app: the owner's switch, consent, errors and the
  engine topic `villapps/people-ai`.
