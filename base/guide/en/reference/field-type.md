# Reference: the field-type atom

Generated from `base/schemas/field-type.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Field-type atom (app/field-types/<name>/type.json or base/field-types/<name>/type.json)

A custom field type: it names a base type and adds declared constraints. The engine enforces those constraints on every write path; the screen code (Editor.tsx, Cell.tsx) lives next to this file and is not read by the engine. A field uses it with "type": "<this id>". Only the constraints that apply to the base type are accepted; date, datetime, boolean, relation and multi_relation take none (a field-type on them only attaches its own screen code; a field using one on a relation still declares its own relation target). Added within v1 (capability field-types-2): it may be built on any of the thirteen new types with the keys a field of that type takes (formats, lock, max_mb, max_seconds, max_count, accept, mode, measure, the bluetooth and serial keys) and, on date, expires; the keys that type requires are required here too, except in the file that registers the screen code of the base type itself (id base.<type>).

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `field-type`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`).
- `description` (optional): `localizedDescription` (see `reference/common`).
- `base` (required): `baseFieldType` (see `reference/common`).
- `pattern` (optional): `pattern` (see `reference/common`).
- `min` (optional): number. Smallest allowed value (integer, decimal, currency).
- `max` (optional): number. Largest allowed value (integer, decimal, currency), or maximum length in characters (text).
- `options` (optional): `options` (see `reference/common`).
- `decimals` (optional): `decimals` (see `reference/common`).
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

## Rules by case

- When `base` is `text`:
  - not allowed: `min`, `options`, `decimals`
  - `max`: integer, at least 1
- When `base` is `choice`:
  - A choice built on top of the base needs its options. The base type itself (id base.choice, the file that registers the screen code of the choice type) has none: each field declares its own.
  - not allowed: `min`, `max`, `pattern`, `decimals`
  - When `id` not pattern `^base\.`:
    - must have `options`
- When `base` is `integer`:
  - not allowed: `pattern`, `options`, `decimals`
  - `min`: integer
  - `max`: integer
- When `base` is `decimal`:
  - not allowed: `pattern`, `options`
- When `base` is one of `date`, `datetime`, `boolean`, `relation`, `multi_relation`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`
- When `base` is `currency`:
  - not allowed: `pattern`, `options`, `decimals`
- When `base` is one of `code`, `location`, `nfc`, `link`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`
- When `base` is one of `file`, `photo`, `video`, `audio`, `scan`, `reading`, `bluetooth`, `serial`:
  - not allowed: `min`, `max`, `pattern`, `options`, `decimals`
- Unless `base` is `code`:
  - not allowed: `formats`
- Unless `base` is `nfc`:
  - not allowed: `lock`
- Unless `base` is one of `photo`, `video`, `audio`, `scan`:
  - not allowed: `max_mb`
- Unless `base` is one of `video`, `audio`:
  - not allowed: `max_seconds`
- Unless `base` is one of `photo`, `scan`:
  - not allowed: `max_count`
- Unless `base` is `file`:
  - not allowed: `accept`
- When `base` is `scan`:
  - `mode`: one of `space`, `object`
  - When `id` not pattern `^base\.`:
    - must have `mode`
- Otherwise:
  - When `base` is one of `bluetooth`, `serial`:
    - `mode`: one of `read`, `listen`
- When `base` is `reading`:
  - When `id` not pattern `^base\.`:
    - must have `measure`
- Otherwise:
  - not allowed: `measure`
- When `base` is `bluetooth`:
  - `format`: `bluetoothFormat` (see `reference/common`)
  - When `id` not pattern `^base\.`:
    - must have `service`, `characteristic`, `mode`, `format`
- Otherwise:
  - not allowed: `service`, `characteristic`, `byte_order`, `offset`
- When `base` is `serial`:
  - `format`: `serialFormat` (see `reference/common`)
  - When `id` not pattern `^base\.`:
    - must have `transport`, `mode`, `format`
- Otherwise:
  - not allowed: `transport`, `vid`, `pid`, `baud`, `bits`, `parity`, `stop`, `end`, `request`, `prefix`, `decimal`
- Unless `base` is one of `bluetooth`, `serial`:
  - not allowed: `format`, `scale`, `unit`, `device`
- Unless `base` is `date`:
  - not allowed: `expires`
