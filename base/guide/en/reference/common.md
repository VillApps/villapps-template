# Reference: shared definitions

Generated from `base/schemas/common.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

Shared definitions (`common.schema.json`), used by every atom kind.

## languageTag

BCP 47 language tag, lower-case language with optional subtags (for example "es", "en", "pt-BR"). (text, at most 35 characters, pattern `^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$`)

## origin

Who provides an atom: "base" (the template base folder), "app" (the app's own folder), "own" (added within v1, license.yaml: what the client adds over a system, in the own folder of an instance) or a third party. Letters and digits only, so that "<origin>_<name>" is unambiguous. (text, pattern `^[a-z][a-z0-9]{0,15}$`)

## atomName

The name part of an atom identifier. Lower-case letters, digits and underscores; matches the file or folder name of the atom. (text, pattern `^[a-z][a-z0-9_]{0,40}$`)

## atomId

Stable atom identifier "<origin>.<name>", independent of the title. The origin must match the folder the file lives in (base/, app/ or, added within v1, own/ of the own folder of an instance) and the name must match the file or folder name. (text, pattern `^[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}$`)

## appId

Identifier of an app on this engine. It is the {app} path segment of the local API and the id of the app atom. (text, pattern `^[a-z][a-z0-9_]{0,40}$`)

## name

A user-chosen name for a field, column, table or parameter, in the user's own language. Lower-case ASCII letters, digits and underscores. (text, pattern `^[a-z][a-z0-9_]{0,62}$`)

## fieldName

Field name. The engine-owned column names are reserved. (`name` (see `reference/common`); not `id`, `created_at`, `updated_at`, `created_by`, `updated_by`)

## columnName

A field name or one of the columns the engine adds to every table. (`name` (see `reference/common`) or one of `id`, `created_at`, `updated_at`, `created_by`, `updated_by`)

## atomClass

Atom classes of v1. "field" and "action" atoms live inside their screen file. Added within v1: "ai-step" (app/ai-steps/<name>.json, capability ai-steps) and "function" (an action with code, app/functions/<name>/function.json with its main.js, capability functions); "load" (a load of Excel or CSV into a capture screen, app/loads/<name>/load.json, capability loads) and "source" (an external database read live, app/sources/<name>/source.json, capability sources); and "entry" (an entry from the internet, app/entries/<name>.json, capability entries). Reserved for later minor versions, not accepted yet: action files, piece. (one of `app`, `screen`, `query`, `menu`, `tool`, `field-type`, `field`, `action`, `ai-step`, `function`, `load`, `source`, `entry`)

## actionName

Built-in actions of a screen. A custom screen (view: custom) only has "view" and, added within v1, "export". Added within v1 (capability exports): "export", taking data out of the app as a file (CSV, XLSX, PDF or paper), apart from viewing it, on capture and custom screens. It is never granted by granting the app or the screen: only a grant of the action itself gives it. owner and admins always have it, also on their app pages; what ai was granted or denied of it decides nothing, and the AI never exports. (one of `view`, `create`, `edit`, `delete`, `export`)

## atomRef

Full atom reference "<class>:<id>". Examples: app:project_plan, screen:app.tareas, field:app.tareas.descripcion, action:app.tareas.delete, query:app.project_phases, ai-step:app.clasificar_queja, function:app.cobrar, load:app.ventas_del_mes, source:app.erp, entry:app.preconsulta, action:app.tareas.export (added within v1). (text, pattern `^(app:[a-z][a-z0-9_]{0,40}|(screen|query|menu|tool|field-type|ai-step|function|load|source|entry):[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}|field:[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}\.[a-z][a-z0-9_]{0,62}|action:[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}\.(view|create|edit|delete|export))$`)

## aliases

Former identifiers of this atom. Renaming an atom keeps its old id here, so granted permissions and stored data follow the new id. Grants follow only the renames the engine applies to that same atom and never pass to another atom that names a former id here; denies of a removed atom stay dormant and apply again when an atom with the same id, or naming that id here, reappears. A table belongs to one screen: a screen that declares a table owned (now or before) by another screen must name that screen here, else the file is invalid (rule table_owned_by_other_screen). (list of `atomId` (see `reference/common`), at most 20 items, no repeats)

## fieldAliases

Former names of this field inside the same screen. Renaming keeps the old name here; the column and its permissions follow. A column belongs to one field: a name or alias used by two fields of the same screen is invalid (rule duplicate_id). (list of `fieldName` (see `reference/common`), at most 20 items, no repeats)

## localizedLabel

Short text the person sees (up to 40 characters): either a plain string in the app language, or a map from language tag to text. A missing language falls back to the app language. (text, from 1 to 40 characters or object, keys: `languageTag` (see `reference/common`), → text, from 1 to 40 characters, at least 1)

## localizedTitle

Title (up to 80 characters): a plain string or a map from language tag to text. (text, from 1 to 80 characters or object, keys: `languageTag` (see `reference/common`), → text, from 1 to 80 characters, at least 1)

## localizedDescription

Longer text (up to 1000 characters): a plain string or a map from language tag to text. (text, from 1 to 1000 characters or object, keys: `languageTag` (see `reference/common`), → text, from 1 to 1000 characters, at least 1)

## group

Permission group. Three are reserved and keep their meaning: owner (the owner of this machine, one person, with everything: the engine's own screens on this machine), ai (everything that reaches the engine through the control channel; it is also the ceiling of every app page, the owner's and a guest's, because the AI writes the page) and admins (people who administer people, groups and their grants, and see and change every record like the owner, but never anything about the owner, the machine or the AI; see openapi.yaml). Any other value is a group the owner or an admin created (customGroup). v1.0 had only owner and ai; this definition only widened. (text, pattern `^[a-z][a-z0-9_]{0,40}$`)

## reservedGroup

The three reserved groups. A group created by a person can never take one of these ids (rule group_reserved). (one of `owner`, `ai`, `admins`)

## customGroup

Id of a group created by the owner or an admin of an app (rule group_name_invalid when it does not fit, group_reserved for owner, ai and admins). It is per app: the same id in two apps names two different groups. (`group` (see `reference/common`); )

## groupLabel

Free label of a group as the person wrote it: one line, 1 to 80 characters, without < or > (rule group_name_invalid). Engine screens show it as text only. (text, pattern `^[^<>\r\n]{1,80}$`)

## accountId

Id of a VillApps account, as the account server issues it: decimal digits, no leading zero. It identifies a person across apps and machines; in records and the audit log it appears as "person:<account>". (text, pattern `^[1-9][0-9]{0,18}$`)

## personName

Name of a person in one app, as the owner or an admin wrote it (or the account's e-mail when nobody did): one line, 1 to 80 characters, without < or > (rule person_name_invalid). Shown as text only. (text, pattern `^[^<>\r\n]{1,80}$`)

## systemId

Id of a system (added within v1, server mode and instances): the app id in the app/app.json of its photo and the system of its manifest.json. Instances of it are apps with ids of their own. (text, pattern `^[a-z][a-z0-9_]{0,40}$`)

## systemVersion

Version of a system photo (added within v1): semantic version, MAJOR.MINOR.PATCH with an optional pre-release or build suffix. (text, at most 64 characters, pattern `^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)([-+][0-9A-Za-z.-]+)?$`)

## contactCode

Contact code of an account (VILLA-XXXX-XXXX). The engine trims it, upper-cases it and folds look-alike characters before asking the account server, so a code typed by hand also works. (text, from 9 to 40 characters)

## suggestedGrant

A permission an atom file asks for. It never grants anything: the engine shows it on its approval and permissions screens (as text only) and the person decides; before approval nothing is granted. The atom must be the file's own atom or one it contains (a field or action of the same screen).

### Properties

- `group` (required): exactly `ai`. Only the ai group can receive suggestions in v1.0; owner always has everything.
- `atom` (required): `atomRef` (see `reference/common`).
- `effect` (required): one of `grant`, `deny`.
- `note` (optional): `localizedDescription` (see `reference/common`).

## suggestedGrants

(list of `suggestedGrant` (see `reference/common`), at most 50 items)

## baseFieldType

The field types the engine stores and validates. Nine in v1.0 (text, choice, integer, decimal, date, datetime, boolean, relation, multi_relation) and, added within v1 (capability field-types-2; the five with files also need files), thirteen more: currency, code, location, file, photo, video, audio, scan, reading, nfc, bluetooth, link, serial (today's moneda, codigo, ubicacion, archivo, foto, video, audio, escaneo, lectura, nfc, bluetooth, liga, puerto_serie). (one of `text`, `choice`, `integer`, `decimal`, `date`, `datetime`, `boolean`, `relation`, `multi_relation`, `currency`, `code`, `location`, `file`, `photo`, `video`, `audio`, `scan`, `reading`, `nfc`, `bluetooth`, `link`, `serial`)

## fileFieldType

Added within v1 (capability files). The base field types whose value is one or more files. They have no column in the screen's table: their files live in the engine (files.yaml). They go neither in list.columns, list.order, list.search, list.totals nor in a filter, and take no default. (one of `file`, `photo`, `video`, `audio`, `scan`)

## currencyCode

Added within v1. ISO 4217 code in upper case. The engine only accepts the codes of its own table (engine check, rule unknown_currency). (text, pattern `^[A-Z]{3}$`)

## codeFormats

Added within v1. code only: the symbologies this field accepts. Without it, any non-empty text. ean13, ean8, upc_a, upc_e and itf14 are checked whole with their check digit; code39 and codabar by length and alphabet; the rest accept any non-empty text, because a typed text does not carry its symbology. With several, fitting one is enough. (list of one of `ean13`, `ean8`, `upc_a`, `upc_e`, `code39`, `code93`, `code128`, `itf14`, `codabar`, `qr`, `datamatrix`, `pdf417`, `aztec`, from 1 to 13 items, no repeats)

## nfcLock

Added within v1. nfc only: after writing a tag, a phone offers to lock it for good. Default false. (true or false)

## maxMb

Added within v1. photo, video, audio and scan: largest size of each file, in MiB. Default: photo 10, video 25, audio 10, scan 50. A file field uses file_max_bytes when declared in app/limits.json, otherwise 10 MiB. The per-app ceiling also applies to media. (integer, from 1 to 2147483647)

## maxSeconds

Added within v1. video and audio: longest duration in seconds. Default: video 60, audio 600. The app sets it as high as it needs; the maximum is only the integer that holds it. The engine checks the duration the device declares (it does not measure the content). (integer, from 1 to 2147483647)

## maxCount

Added within v1. How many files the field holds: photo (default 10) and scan (default 1). The app sets it as high as it needs; the maximum is only the integer that holds it. video, audio and file hold one and take no such key. (integer, from 1 to 2147483647)

## fileKinds

Added within v1. file only: which contents can be uploaded to the field, by a person, their AI or an action alike. Without it: jpeg, png and pdf. any: any file at all. The content must be of a declared kind: jpeg, png, pdf, xlsx, docx and pptx by their signature (a workbook with macros or with a password is none of them: any takes it); zip is any zip, documents included; csv, json and xml have no signature: a text whose name ends that way; txt is any text. What is not JPEG, PNG or PDF is only ever served as a download, never shown in the page (files.yaml). Narrowing the list applies to what is uploaded from then on; what the field already holds stays. (list of one of `jpeg`, `png`, `pdf`, `xlsx`, `docx`, `pptx`, `csv`, `txt`, `json`, `xml`, `zip`, `any`, at least 1 items, no repeats)

## fieldMode

Added within v1. bluetooth and serial: read (one value) or listen (live, until the person takes one). scan: space or object. (one of `read`, `listen`, `space`, `object`)

## readingMeasure

Added within v1. reading only. Unit, range and decimals: inclination degrees 0..90, 1; heading degrees 0..359, 0; altitude m -500..9000, 1; steps 0..9999999, 0; pressure hPa 300..1100, 1; light lx 0..999999, 0; distance m 0..1000, 2. (one of `inclination`, `heading`, `altitude`, `steps`, `pressure`, `light`, `distance`)

## bluetoothUuid

Added within v1. Bluetooth UUID of 16 bits (4 hex), 32 bits (8 hex) or 128 bits. (text, pattern `^([0-9A-Fa-f]{4}|[0-9A-Fa-f]{8}|[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})$`)

## bluetoothFormat

Added within v1. How the bytes of the characteristic become a value. utf8 and hex give text; the rest, a number. (one of `utf8`, `hex`, `uint8`, `int8`, `uint16`, `int16`, `uint32`, `int32`, `float32`, `ieee11073_16`, `ieee11073_32`)

## serialFormat

Added within v1. text: the line after the prefix, without trailing NUL, CR, LF, tabs and spaces. number: the first number after the prefix. (one of `text`, `number`)

## byteOrder

Added within v1. bluetooth: byte order of a number. Default le. (one of `le`, `be`)

## byteOffset

Added within v1. bluetooth: bytes skipped at the start of the value. Default 0. (integer, from 0 to 511)

## readScale

Added within v1. bluetooth, and serial with format number: the number read is multiplied by this. Default 1. (number)

## readUnit

Added within v1. bluetooth, and serial with format number: unit stored with the value. (text, from 1 to 12 characters)

## deviceName

Added within v1. Prefix of the device's name: bluetooth (a device that does not advertise its service) and serial over bluetooth_classic. (text, from 1 to 30 characters)

## serialTransport

Added within v1. usb (a serial port with a USB vendor id) or bluetooth_classic (an SPP device already paired in the system). (one of `usb`, `bluetooth_classic`)

## usbId

Added within v1. USB vendor or product id, 4 hex digits. pid needs vid. usb only. (text, pattern `^[0-9A-Fa-f]{4}$`)

## serialBaud

Added within v1. Default 9600. usb only. (one of `1200`, `2400`, `4800`, `9600`, `14400`, `19200`, `38400`, `57600`, `115200`, `230400`, `460800`, `921600`)

## serialBits

Added within v1. Data bits. Default 8. (one of `7`, `8`)

## serialParity

Added within v1. Default none. (one of `none`, `even`, `odd`)

## serialStop

Added within v1. Stop bits. Default 1. (one of `1`, `2`)

## serialEnd

Added within v1. The real characters that end each line the device sends. Default CR LF. (one of `
`, `
`, ``)

## serialRequest

Added within v1. Bytes in hex (1 to 64) sent before reading, so the device answers. (text, pattern `^([0-9A-Fa-f]{2}){1,64}$`)

## serialPrefix

Added within v1. Text the line that counts starts with; it is removed from the value. (text, from 1 to 32 characters)

## decimalMark

Added within v1. serial with format number: decimal mark the device sends. Default point. (one of `point`, `comma`)

## expires

Added within v1 (capability field-types-2). date only: the date is an expiry. notice_days: from how many days before it counts as about to expire (default 30). reject: a write that sets or changes the field to a day before today (the local day of the engine's machine) is refused (rule expired). Expired = a day before today; about to expire = from today to today + notice_days; valid = later; no value = no state.

### Properties

- `notice_days` (optional): integer, from 0 to 365.
- `reject` (optional): true or false.

## serialLine

Added within v1. What a serial field says of its line: usb takes no device name; bluetooth_classic takes no vid, pid nor baud (it opens at 9600). (object)

## pattern

Regular expression the whole text value must match (ECMAScript syntax without lookaround or backreferences, so every engine path evaluates it the same). The engine rejects a pattern that does not compile (rule invalid_pattern). (text, from 1 to 200 characters)

## options

Allowed values of a choice. They are the stored values. (list of text, from 1 to 60 characters, from 1 to 50 items, no repeats)

## decimals

Digits after the decimal point of a decimal (default 2). Values with more digits are rejected, never rounded. (integer, from 1 to 6)

## dateValue

Calendar date YYYY-MM-DD with a four-digit year. (text, pattern `^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$`)

## datetimeValue

Date and time, RFC 3339 with an explicit offset. (text, format `date-time`)

## decimalValue

A decimal value. On read the engine always returns the canonical text form (exact). On write it accepts that text form or a JSON number of at most 15 significant digits. (text, at most 40 characters, pattern `^-?(0|[1-9][0-9]*)(\.[0-9]+)?$` or number)

## filterValue

(text or number or true or false, at most 200 characters)

## filterCondition

One condition on a field. Operators valid per type: text and relation (by its label): contains, not_contains, eq, ne, empty, not_empty; integer and decimal: eq, ne, gt, lt, between, empty, not_empty; date and datetime (by day): eq, gte, lte, between, empty, not_empty; choice: eq, ne, empty, not_empty; boolean: eq. Added within v1: currency as decimal; code, nfc and link as text; location, reading, bluetooth, serial and the file types take no condition. "between" uses value and value2; empty and not_empty take no value. Added within v1: date with expires also takes validity, whose value is a validityValue. Added within v1: in a list requested through the API, eq and ne of a relation with a number compare the id of the record it points to, not its label (the list of a detail); a filter declared in an atom compares only the label. Added within v1 (capability location-filter): in a list requested through the API, location takes empty and not_empty (whether it has a place); a filter declared in an atom still takes none.

### Properties

- `field` (required): `columnName` (see `reference/common`).
- `op` (required): one of `contains`, `not_contains`, `eq`, `ne`, `gt`, `lt`, `gte`, `lte`, `between`, `empty`, `not_empty`, `validity`.
- `value` (optional): `filterValue` (see `reference/common`).
- `value2` (optional): `filterValue` (see `reference/common`).

### Rules by case

- When `op` is `validity`:
  - must have `value`
  - not allowed: `value2`
  - `value`: `validityValue` (see `reference/common`)

## validityValue

Added within v1 (capability screen-pieces). What the operator validity keeps, on a date field that declares expires (else rule validity_needs_expires): expired (the day is before today; the day itself is still valid), expiring (from today to today plus the field's notice days), attention (expired or expiring) and valid (after that). A record without the date is in none. Today is the caller's day (the today parameter of the call), or the engine's local day when the call sends none. (one of `attention`, `expired`, `expiring`, `valid`)

## near

Added within v1 (capability screen-pieces). Near a point: orders a list by the distance from the point to the value of a location field (nearest first, then id descending; records without a valid location last). With radius, only the records at that distance or less (the limit itself is in), and totals and total count only those. Distances are haversine metres over a sphere of 6371000 m; a mile is 1609.344 m. It is part of one call, never stored and never declared in a file; it does not go together with order. field: a location field of the screen (rule near_not_location).

### Properties

- `field` (required): `fieldName` (see `reference/common`).
- `lat` (required): number, from -90 to 90.
- `lng` (required): number, from -180 to 180.
- `radius` (optional): object. Absent: no limit, the point only orders.
  - `value` (required): one of `1`, `2`, `5`, `10`, `25`, `50`, `100`.
  - `unit` (required): one of `km`, `mi`.

## filterGroupInner

Innermost group: conditions only.

### Properties

- `all` (optional): list of `filterCondition` (see `reference/common`), at least 1 items.
- `any` (optional): list of `filterCondition` (see `reference/common`), at least 1 items.

## filterGroup

A group combining its children with all (AND) or any (OR).

### Properties

- `all` (optional): list of `filterCondition` (see `reference/common`) or `filterGroupInner` (see `reference/common`), at least 1 items.
- `any` (optional): list of `filterCondition` (see `reference/common`) or `filterGroupInner` (see `reference/common`), at least 1 items.

## filter

List filter: its items are combined with AND. Groups nest at most two levels below this list; at most filter_max_conditions conditions in total (app/limits.json, 50 by default; engine check, rule too_many_conditions). (list of `filterCondition` (see `reference/common`) or `filterGroup` (see `reference/common`), at least 1 items)

## schemaPointer

Optional editor hint: path to the schema this file follows. Ignored by the engine. (text, at most 300 characters)
