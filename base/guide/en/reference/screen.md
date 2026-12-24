# Reference: the screen atom

Generated from `base/schemas/screen.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Screen atom (app/screens/<name>/screen.json)

A screen. Either a capture screen (view: capture, the default): a table with declared fields, a declared list and the built-in actions view, create, edit and delete; or a screen with its own view (view: custom): a View.tsx next to this file that reads through query atoms. Each field is a field atom (field:<screen id>.<field name>) and each action an action atom (action:<screen id>.<action>). Changes with live data: adding or widening applies by itself; removing a field or the screen while it holds data waits for the person (pending change); a type change that narrows is rejected (rule type_change_narrows); tightening a rule applies only to what is written from then on.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `screen`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`).
- `description` (optional): `localizedDescription` (see `reference/common`).
- `hidden` (optional): true or false. Kept out of menus; still reachable by id. Default false.
- `view` (optional): one of `capture`, `custom`. capture (default): the engine-declared capture screen. custom: the screen's own View.tsx renders it.
- `table` (optional): `name` (see `reference/common`). Table in the app's data schema. Capture screens only. A table belongs to one screen: declaring a table that another screen owns or owned, without naming that screen in aliases, is an invalid file (rule table_owned_by_other_screen).
- `allows` (optional): list of one of `create`, `edit`, `delete`, at most 3 items, no repeats. Which writing actions this screen offers at all, for everyone including the owner. Default: all three. Viewing is always offered. Permissions can only narrow this further: removing an action keeps its grants dormant, and adding it back restores them (a denied action stays denied).
- `fields` (optional): list of `field` (below), from 1 to 64 items. Fields, in form order. Field names are unique within the screen.
- `list` (optional): `list` (below).
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).
- `notices` (optional): object. Added within v1 (notices.yaml, capability notices). Capture screens only. Notices to the people who see this screen and the record when one of its records is created, edited or deleted, written by anyone (the app page, the AI, a batch, the initial load or an action with code); never to whoever made the change. events: which changes notify. to: a text field of this screen whose value names one person (an account id, or person:<account>); with it, only that person is notified, and only if they see the screen and the record. The first notice of a screen goes out 5 s after the change and what follows within the minute goes out together. The owner can turn the notices of a screen off on an engine screen. reminders (added within v1): the phone of each person reads the records that person sees (with to, only theirs) and reminds them before the date in field, which is a date or datetime field of this screen; before counts back from it in exactly one unit, and with a date field it is days and the reminder sounds at at (HH:MM, 09:00 without it). pending (added within v1): true also notifies when a save makes a record enter what is pending of this screen (the key pending, which must be declared; else rule notices_pending_without_pending), to whoever sees its field; in one save it takes the place of create and edit, and with due only a save that moves the date notifies. At least one of events, reminders and pending.
  - `events` (optional): list of one of `create`, `edit`, `delete`, from 1 to 3 items, no repeats.
  - `to` (optional): `fieldName` (see `reference/common`).
  - `pending` (optional): exactly `true`.
  - `reminders` (optional): list of `reminder` (below), from 1 to 3 items.
- `biometrics` (optional): object. Added within v1. Capture screens only. On a phone, the person confirms with their face, fingerprint or the phone's lock before the named writes of this screen; without it, or on a phone without a lock, nothing is written. The phone confirms it and nothing about it is kept; other ways in are not affected.
  - `confirm` (required): list of one of `create`, `edit`, `delete`, from 1 to 3 items, no repeats.
- `details` (optional): list of object, from 1 to 3 items. Added within v1 (app-state.yaml, capability screen-pieces). Detail panels of a record's form: the records of another capture screen that point to the record, read only, with that screen's list columns, its fixed filter and its list.wrap; opening one opens its own form, with the way back. A record not saved yet shows none, and a screen the person may not view is left out. Read with the detail parameter of listRecords.
  - `screen` (required): `atomId` (see `reference/common`). The child capture screen (unknown_reference when it does not exist).
  - `by` (required): `fieldName` (see `reference/common`). Field of the child screen that points to this screen's record: a relation to a screen of this screen's table, or an integer holding its id (engine check, rule detail_not_linked).
  - `title` (optional): `localizedLabel` (see `reference/common`). Default: the child screen's title.
- `details_position` (optional): one of `below`, `right`, `left`. Added within v1. Where the details go next to the form: below (default), right or left. Beside the form both share the width; in a narrow window they stack again. A layout of the form wins over it.
- `joins` (optional): list of object, from 1 to 5 items. Added within v1 (capability screen-pieces). Columns of the list brought from a related record, read only: each join follows one relation field of this screen (via, at most once) and brings fields of the record it points to. They format, order and filter by the type of the field they bring; the form does not know them (they are edited in their own screen), search and totals never use them, and writing one is rule read_only_field. The list shows exactly this screen's records: one without its related record, or whose related record is outside the caller's row rules, has them null. A caller who may not view via, the related screen or the field brought gets the column omitted and named in denied_fields, and ordering or filtering by it is refused as with a denied field.
  - `via` (required): `fieldName` (see `reference/common`). A relation field of this screen (engine check, rule join_not_relation).
  - `columns` (required): list of `joinColumn` (below), from 1 to 8 items.
- `pending` (optional): object, at least 2, at most 2. Added within v1 (app-state.yaml, capability screen-pieces). Which records are waiting for someone: a field and exactly one operator. The number of records the caller sees that match it (and the list's fixed filter) shows next to the screen in the menu and in "Pending for you" of the home page (getHome), whose way in opens the list with that condition as an ordinary filter; 0 shows nothing. equals: boolean, choice (one of its options), text, code, nfc, link, integer, decimal or currency. greater_than and less_than: integer, decimal or currency. due: a date field that declares expires; counts expired plus expiring (validity attention). A field of another type is rule pending_field_type, a value that does not fit the field is pending_value, and due on a date without expires is validity_needs_expires.
  - `field` (required): `fieldName` (see `reference/common`).
  - `equals` (optional): `filterValue` (see `reference/common`).
  - `greater_than` (optional): number.
  - `less_than` (optional): number.
  - `due` (optional): exactly `true`.
- `derive` (optional): object. Added within v1 (capability screen-pieces). A suggested record: when the person saves a record whose boolean field when turns true (a new record with it true, or an edit from false or empty to true; saving it again does nothing), the app page opens the form of another screen prefilled with the mapping, to adjust and save or to discard. The engine writes nothing by itself, the suggestion never chains, and it does not show to who may not create there. One per screen. screen: another capture screen, of another table (rule derive_same_table), that allows create (rule derive_target_no_create).
  - `when` (required): `fieldName` (see `reference/common`). A boolean field of this screen (engine check, rule derive_when_not_boolean).
  - `screen` (required): `atomId` (see `reference/common`).
  - `title` (optional): `localizedTitle` (see `reference/common`). Heading of the suggestion.
  - `fields` (required): list of object, from 1 to 10 items. Each row fills one field of the target, at most once (rule duplicate_id), from a field of this screen (from) or with a constant (value). Compatible types (else rule derive_field_type): text, code, nfc and link among themselves and from choice; integer, decimal and currency among themselves; date to date or datetime (at 00:00), datetime to datetime; boolean to boolean; choice only from choice; relation only to a relation of the same screen. Never a target of type multi_relation, file, photo, video, audio, scan, location, reading, bluetooth or serial. A constant must fit the target (rule derive_value), and a relation takes none.
    - `field` (required): `fieldName` (see `reference/common`).
    - `from` (optional): `fieldName` (see `reference/common`).
    - `value` (optional): `filterValue` (see `reference/common`).
    - Exactly one of these forms: `from` or `value`
- `panel` (optional): exactly `true`. Added within v1 (capability screen-pieces). The screen has a panel of its own at the foot of the list: a Panel.tsx next to this file, found by being there (engine check, rule panel_missing when it is not). It is page code like View.tsx and acts with the same permissions; its buttons are actions with code (function atoms).
- `capture` (optional): `capture` (below).
- `layout` (optional): object, at least 1. Added within v1 (app-state.yaml, capability screen-pieces). How the form and the list are arranged on a grid of 12 columns. Each part is independent; without one, that part shows as it always did. The layout the owner arranged on the screen wins over this one, part by part, and no edit of this file changes it (getLayout, setLayout). Engine checks (the same for both): a block the part has not (layout_unknown_block) or named twice (layout_repeated_block), x plus width over 12 (layout_out_of_grid), a height under the block's minimum (layout_block_too_small), hiding a required field without a default that applies (layout_required_hidden) or the table (layout_table_hidden), hiding every block of the form (layout_nothing_visible), and a list part on a screen without panel (layout_list_needs_panel).
  - `form` (optional): `formBlocks` (below).
  - `list` (optional): `listBlocks` (below).
- `keeping` (optional): object, at least 1. Added within v1 (keeping.yaml, capability keeping). Capture screens only. How the records of this screen are kept; the app's database enforces it on every door, also for the owner. Once a record is frozen or retired this key only tightens: loosening it, or removing the screen or any of its fields, is an invalid file (rules keeping_weakened and keeping_holds_records). Without this key everything works as before.
  - `freeze` (optional): object. A record whose field takes one of these values is frozen: it is never edited, reopened or deleted again. To correct it, add a record of another screen that points at it. field: a choice field of this screen (engine check, rule unknown_reference). values: options of it (engine check, rule one_of). Declaring it when records already hold one of the values waits for the owner (pending change freeze_existing).
    - `field` (required): `fieldName` (see `reference/common`).
    - `values` (required): `options` (see `reference/common`).
  - `delete` (optional): exactly `retire`. retire: deleting a record keeps its row and hides it from everyone but the owner's engine screen.
  - `retain` (optional): object, at least 1, at most 1. How long a frozen or retired record is kept before the owner may purge it, counted from when it froze (or from when it was retired, if it never froze). Exactly one unit. Without it, it is kept forever.
    - `days` (optional): integer, from 1 to 365000.
    - `months` (optional): integer, from 1 to 12000.
    - `years` (optional): integer, from 1 to 1000.
  - `log` (optional): list of one of `read`, `print`, from 1 to 2 items, no repeats. What leaves an audit entry besides writes: read (a record's values delivered to a person, an AI or code) and print.
- `tracking` (optional): object. Added within v1 (tracking.yaml, capability tracking). Capture screens only. The records of this screen are the points of people's routes: they come in only from a phone and are never edited; the app's database enforces it on every door, also for the owner. allows is [] or ["delete"] (engine check, rule tracking_allows); no other field is required without a default (tracking_field_rule); of keeping, only log (tracking_keeping); nothing points at these records (tracking_pointed) and no load writes them (tracking_load_target).
  - `point` (required): `fieldName` (see `reference/common`). The location field (engine checks: unknown_reference, tracking_field_type).
  - `person` (required): `fieldName` (see `reference/common`). The text field that receives the person's account.
  - `time` (required): `fieldName` (see `reference/common`). The datetime field that receives the time of capture.
  - `job` (optional): `fieldName` (see `reference/common`). The relation field that receives the record the route is about.
  - `schedule` (optional): list of object, from 1 to 14 items. When a route may run, in the phone's local time; always if absent. from goes before to and slots of one day do not overlap (engine check, rule tracking_schedule).
    - `days` (required): list of one of `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`, from 1 to 7 items, no repeats.
    - `from` (required): text, pattern `^([01][0-9]|2[0-3]):[0-5][0-9]$`.
    - `to` (required): text, pattern `^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$`.
  - `delete_after_days` (optional): integer, from 1 to 730. After how many days points are deleted; nothing is deleted until the owner accepts it on an engine screen.
- `exports` (optional): list of `atomId` (see `reference/common`), at most 64 items, no repeats. Added within v1 (capability exports). Custom screens only: the query atoms whose rows this screen's export permission (action:<screen id>.export) covers, by id. Each must be a query of the app (engine check, rule unknown_reference). Exporting a query from this screen needs the export action on this screen and the query (and its source, if it has one) granted. Without exports the screen may still print or save a PDF with the same permission.

## Rules by case

- When `view` is `custom`:
  - not allowed: `table`, `allows`, `fields`, `list`, `notices`, `keeping`, `tracking`, `biometrics`, `details`, `details_position`, `joins`, `pending`, `derive`, `panel`, `capture`, `layout`
- Otherwise:
  - must have `table`, `fields`, `list`
  - not allowed: `exports`

## Parts used above

### joinColumn

One column brought by a join. name: how this screen calls it (in list.columns, list.order, list.wrap and filters), unique among its fields, its other join columns and the engine columns (rule duplicate_id). field: a field of the related screen, or one of its engine columns, of type text, choice, integer, decimal, currency, date, datetime, boolean, code, nfc or link (rule join_column_type). label: default the label of that field; an engine column needs one.

#### Properties

- `name` (required): `fieldName` (see `reference/common`).
- `field` (required): `columnName` (see `reference/common`).
- `label` (optional): `localizedLabel` (see `reference/common`).

#### Rules by case

- When `field` is one of `id`, `created_at`, `updated_at`, `created_by`, `updated_by`:
  - must have `label`

### capture

Added within v1 (capability screen-pieces). Capture sequences: a button of the list that runs several fields in a row. sequences create a record (the screen allows create, rule capture_needs_create; only who may create sees the button); update finds an existing record by its first step and changes it (the screen allows edit, rule capture_needs_edit; only who may edit). At most 3 between both lists (rule capture_too_many); ids and names are unique across both (rule duplicate_id, names without case).

#### Properties

- `sequences` (optional): list of `captureSequence` (below), from 1 to 3 items.
- `update` (optional): list of `captureSequence` (below), from 1 to 3 items. The first step is a code or nfc field (rule capture_first_step): it finds the record and is not rewritten; the other steps are the fields it changes. One match goes on with that record; none says so and, to who may create, offers a new record with that code (it ends the series); several let the person choose (over 20 asks to narrow). A sequence with a single step, no keep and at_end save writes nothing and is refused (rule capture_update_changes_nothing).

### captureSequence

steps: fields of this screen, in order, of type code, location, nfc (reads the tag, never writes it), photo, video, audio, file, text, reading or scan (rule capture_step_type); each opens the capture of its type, the person may skip it or cancel, and a step this machine does not capture (reading and scan on a computer) is skipped and left to the form. at_end: form (default) opens the record to review and save; save saves it by itself if it is valid, else opens the form with the error and nothing is lost. in_series: after each save it starts again until the person stops it, counting them; a code already read or already in the table says so without stopping. keep: fields with a column that are not steps (rules capture_keep_no_column, capture_keep_is_step) whose value passes from one record of the series to the next; with keep the first round always ends in the form, and an update copies only what the person set or changed in it.

#### Properties

- `id` (required): `atomName` (see `reference/common`).
- `name` (required): text, from 1 to 30 characters, pattern `\S` or object, keys: `languageTag` (see `reference/common`), → text, from 1 to 30 characters, pattern `\S`, at least 1. The button's label: up to 30 characters, not only blanks; a plain string or a map from language tag to text.
- `steps` (required): list of `fieldName` (see `reference/common`), from 1 to 8 items, no repeats.
- `at_end` (optional): one of `form`, `save`. Default form.
- `in_series` (optional): true or false. Default false.
- `keep` (optional): list of `fieldName` (see `reference/common`), from 1 to 19 items, no repeats.

### formBlocks

Blocks of the form: each field by its name and each detail as detail.<screen id>. Minimum height: 2 for a field, 4 for file and location, 5 for photo, video and audio and 6 for a detail. A row of the form is lower than one of the list, so y reaches 399. At most one block per field (64) and per detail (3). list of object, from 1 to 67 items.

  - `block` (required): text, pattern `^([a-z][a-z0-9_]{0,62}|detail\.[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40})$`.
  - `x` (required): integer, from 0 to 11.
  - `y` (required): integer, from 0 to 399.
  - `width` (required): integer, from 1 to 12.
  - `height` (required): integer, from 1 to 40.
  - `hidden` (optional): true or false. Default false. Hiding a field only takes it off the form: its value stays, in the list, the exports and for whoever may see it. Permissions, not layout, protect a field.

### listBlocks

Blocks of the list, only on a screen with panel. Minimum height: 4 for the table and 2 for the panel. list of object, from 1 to 2 items.

  - `block` (required): one of `table`, `panel`.
  - `x` (required): integer, from 0 to 11.
  - `y` (required): integer, from 0 to 199.
  - `width` (required): integer, from 1 to 12.
  - `height` (required): integer, from 1 to 40.
  - `hidden` (optional): true or false. Default false. The table is never hidden.

### reminder

One reminder of notices.reminders. before has exactly one unit.

#### Properties

- `field` (required): `fieldName` (see `reference/common`).
- `before` (required): object, at least 1, at most 1.
  - `minutes` (optional): integer, from 0 to 1440.
  - `hours` (optional): integer, from 0 to 168.
  - `days` (optional): integer, from 0 to 60.
- `at` (optional): text, pattern `^([01][0-9]|2[0-3]):[0-5][0-9]$`.

### relationTarget

Target of a relation: the capture screen it points to and the fields shown as its label (1 to 3).

#### Properties

- `screen` (required): `atomId` (see `reference/common`).
- `display` (required): list of `columnName` (see `reference/common`), from 1 to 3 items, no repeats.

### field

A field (and a field atom). type is one of the base types (twenty-two; nine in v1.0) or the id of a field-type atom (contains a dot). Only the rules that apply to the type are accepted.

#### Properties

- `name` (required): `fieldName` (see `reference/common`).
- `aliases` (optional): `fieldAliases` (see `reference/common`).
- `label` (required): `localizedLabel` (see `reference/common`).
- `type` (required): `baseFieldType` (see `reference/common`) or `atomId` (see `reference/common`).
- `required` (optional): true or false. A value must be present on create, and cannot be cleared on edit. Default false.
- `min` (optional): number. integer, decimal, currency: smallest allowed value.
- `max` (optional): number. integer, decimal, currency: largest allowed value. text: maximum length in characters.
- `pattern` (optional): `pattern` (see `reference/common`).
- `options` (optional): `options` (see `reference/common`).
- `decimals` (optional): `decimals` (see `reference/common`).
- `default` (optional): text or number or true or false. Value used on create when none is sent. Must itself pass the field's rules (engine check, rule invalid_default). While the field is denied to the AI, a file edit cannot set, change or remove it (engine check, rule default_on_denied_field).
- `relation` (optional): `relationTarget` (below).
- `formats` (optional): `codeFormats` (see `reference/common`).
- `lock` (optional): `nfcLock` (see `reference/common`).
- `max_mb` (optional): `maxMb` (see `reference/common`).
- `max_seconds` (optional): `maxSeconds` (see `reference/common`).
- `max_count` (optional): `maxCount` (see `reference/common`).
- `accept` (optional): `fileKinds` (see `reference/common`).
- `mode` (optional): `fieldMode` (see `reference/common`).
- `measure` (optional): `readingMeasure` (see `reference/common`).
- `service` (optional): `bluetoothUuid` (see `reference/common`).
- `characteristic` (optional): `bluetoothUuid` (see `reference/common`).
- `format` (optional): text. Added within v1. bluetooth (bluetoothFormat) and serial (serialFormat): how what the device sends becomes a value.
- `byte_order` (optional): `byteOrder` (see `reference/common`).
- `offset` (optional): `byteOffset` (see `reference/common`).
- `scale` (optional): `readScale` (see `reference/common`).
- `unit` (optional): `readUnit` (see `reference/common`).
- `device` (optional): `deviceName` (see `reference/common`).
- `transport` (optional): `serialTransport` (see `reference/common`).
- `vid` (optional): `usbId` (see `reference/common`).
- `pid` (optional): `usbId` (see `reference/common`).
- `baud` (optional): `serialBaud` (see `reference/common`).
- `bits` (optional): `serialBits` (see `reference/common`).
- `parity` (optional): `serialParity` (see `reference/common`).
- `stop` (optional): `serialStop` (see `reference/common`).
- `end` (optional): `serialEnd` (see `reference/common`).
- `request` (optional): `serialRequest` (see `reference/common`).
- `prefix` (optional): `serialPrefix` (see `reference/common`).
- `decimal` (optional): `decimalMark` (see `reference/common`).
- `expires` (optional): `expires` (see `reference/common`).

#### Rules by case

- When `type` is `text`:
  - not allowed: `min`, `options`, `decimals`, `relation`
  - `max`: integer, at least 1
  - `default`: text
- When `type` is `choice`:
  - must have `options`
  - not allowed: `min`, `max`, `pattern`, `decimals`, `relation`
  - `default`: text
- When `type` is `integer`:
  - not allowed: `pattern`, `options`, `decimals`, `relation`
  - `min`: integer
  - `max`: integer
  - `default`: integer
- When `type` is `decimal`:
  - not allowed: `pattern`, `options`, `relation`
  - `default`: `decimalValue` (see `reference/common`)
- When `type` is `date`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`, `relation`
  - `default`: `dateValue` (see `reference/common`)
- When `type` is `datetime`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`, `relation`
  - `default`: `datetimeValue` (see `reference/common`)
- When `type` is `boolean`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`, `relation`
  - `default`: true or false
- When `type` is one of `relation`, `multi_relation`:
  - must have `relation`
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`, `default`
- When `type` is `atomId` (see `reference/common`):
  - A field using a field-type atom takes its constraints from that atom. It may only add required, default and, when the field-type is built on a relation, its relation target (engine check, rule relation_required). A field whose field-type is built on relation or multi_relation takes no default, exactly as those base types (engine check, rule false schema at /fields/<i>/default). Added within v1: neither does one built on reading, bluetooth, serial or a file type.
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`
- When `type` is `currency`:
  - not allowed: `pattern`, `options`, `decimals`, `relation`
  - `default`: `decimalValue` (see `reference/common`)
- When `type` is one of `code`, `location`, `nfc`, `link`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`, `relation`
  - `default`: text
- When `type` is one of `file`, `photo`, `video`, `audio`, `scan`, `reading`, `bluetooth`, `serial`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`, `relation`, `default`
- Unless `type` is `code`:
  - not allowed: `formats`
- Unless `type` is `nfc`:
  - not allowed: `lock`
- Unless `type` is one of `photo`, `video`, `audio`, `scan`:
  - not allowed: `max_mb`
- Unless `type` is one of `video`, `audio`:
  - not allowed: `max_seconds`
- Unless `type` is one of `photo`, `scan`:
  - not allowed: `max_count`
- Unless `type` is `file`:
  - not allowed: `accept`
- When `type` is `scan`:
  - must have `mode`
  - `mode`: one of `space`, `object`
- Otherwise:
  - When `type` is one of `bluetooth`, `serial`:
    - `mode`: one of `read`, `listen`
- When `type` is `reading`:
  - must have `measure`
- Otherwise:
  - not allowed: `measure`
- When `type` is `bluetooth`:
  - must have `service`, `characteristic`, `mode`, `format`
  - `format`: `bluetoothFormat` (see `reference/common`)
- Otherwise:
  - not allowed: `service`, `characteristic`, `byte_order`, `offset`
- When `type` is `serial`:
  - must have `transport`, `mode`, `format`
  - `format`: `serialFormat` (see `reference/common`)
- Otherwise:
  - not allowed: `transport`, `vid`, `pid`, `baud`, `bits`, `parity`, `stop`, `end`, `request`, `prefix`, `decimal`
- Unless `type` is one of `bluetooth`, `serial`:
  - not allowed: `format`, `scale`, `unit`, `device`
- Unless `type` is `date`:
  - not allowed: `expires`

### list

The list of a capture screen. The engine builds it: no SQL. Totals are computed over all rows that match the current search and filters (not only the page), with the caller's permissions.

#### Properties

- `columns` (required): list of `columnName` (see `reference/common`), from 1 to 8 items, no repeats. Columns of the list. A column on a field denied to the caller is omitted and the field named in denied_fields. Added within v1: it may also name a join column (its name); own and join columns count together.
- `order` (optional): object. Default order. Default: id descending. For a caller denied this column the order falls back to id descending.
  - `column` (required): `columnName` (see `reference/common`).
  - `dir` (optional): one of `asc`, `desc`. Default asc.
- `filter` (optional): `filter` (see `reference/common`). Fixed filter always applied to this list, combined with AND with whatever the caller adds. If it uses a field denied to the caller, listing answers 403 permission_denied naming the field (rule fixed_filter_denied_field).
- `search` (optional): list of `fieldName` (see `reference/common`), at most 4 items, no repeats. Fields the free-text search looks in (text, choice and relation labels; added within v1, code, nfc and link, and reading, bluetooth and serial by their stored text). Without it the list has no search. Fields denied to the caller are skipped.
- `totals` (optional): list of `fieldName` (see `reference/common`), at most 8 items, no repeats. integer, decimal or (added within v1) currency fields summed over the matching rows (engine check, rule totals_not_numeric). A total on a field denied to the caller is omitted.
- `hierarchy` (optional): `fieldName` (see `reference/common`). Added within v1 (capability screen-pieces). The field that points to the parent record of the same table: a relation to a screen of this table, or an integer holding its id (engine check, rule hierarchy_field). The list then offers the tree: records indented by level, to expand and collapse, over the rows of the current page; a record whose parent is not in the page shows as a root. For a caller denied this field the list offers no tree.
- `wrap` (optional): list of `columnName` (see `reference/common`), from 1 to 8 items, no repeats. Added within v1 (capability screen-pieces). Columns whose text shows whole, on several lines, instead of cut; each one is in columns (engine check, rule wrap_not_in_columns).
