# Referencia: el átomo field-type

Generada de `base/schemas/field-type.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Field-type atom (app/field-types/<name>/type.json or base/field-types/<name>/type.json)

A custom field type: it names a base type and adds declared constraints. The engine enforces those constraints on every write path; the screen code (Editor.tsx, Cell.tsx) lives next to this file and is not read by the engine. A field uses it with "type": "<this id>". Only the constraints that apply to the base type are accepted; date, datetime, boolean, relation and multi_relation take none (a field-type on them only attaches its own screen code; a field using one on a relation still declares its own relation target). Added within v1 (capability field-types-2): it may be built on any of the thirteen new types with the keys a field of that type takes (formats, lock, max_mb, max_seconds, max_count, accept, mode, measure, the bluetooth and serial keys) and, on date, expires; the keys that type requires are required here too, except in the file that registers the screen code of the base type itself (id base.<type>).

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `field-type`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`).
- `title` (obligatoria): `localizedTitle` (ver `reference/common`).
- `description` (opcional): `localizedDescription` (ver `reference/common`).
- `base` (obligatoria): `baseFieldType` (ver `reference/common`).
- `pattern` (opcional): `pattern` (ver `reference/common`).
- `min` (opcional): número. Smallest allowed value (integer, decimal, currency).
- `max` (opcional): número. Largest allowed value (integer, decimal, currency), or maximum length in characters (text).
- `options` (opcional): `options` (ver `reference/common`).
- `decimals` (opcional): `decimals` (ver `reference/common`).
- `formats` (opcional): `codeFormats` (ver `reference/common`).
- `lock` (opcional): `nfcLock` (ver `reference/common`).
- `max_mb` (opcional): `maxMb` (ver `reference/common`).
- `max_seconds` (opcional): `maxSeconds` (ver `reference/common`).
- `max_count` (opcional): `maxCount` (ver `reference/common`).
- `accept` (opcional): `fileKinds` (ver `reference/common`).
- `mode` (opcional): `fieldMode` (ver `reference/common`).
- `measure` (opcional): `readingMeasure` (ver `reference/common`).
- `service` (opcional): `bluetoothUuid` (ver `reference/common`).
- `characteristic` (opcional): `bluetoothUuid` (ver `reference/common`).
- `format` (opcional): texto. Added within v1. bluetooth (bluetoothFormat) and serial (serialFormat): how what the device sends becomes a value.
- `byte_order` (opcional): `byteOrder` (ver `reference/common`).
- `offset` (opcional): `byteOffset` (ver `reference/common`).
- `scale` (opcional): `readScale` (ver `reference/common`).
- `unit` (opcional): `readUnit` (ver `reference/common`).
- `device` (opcional): `deviceName` (ver `reference/common`).
- `transport` (opcional): `serialTransport` (ver `reference/common`).
- `vid` (opcional): `usbId` (ver `reference/common`).
- `pid` (opcional): `usbId` (ver `reference/common`).
- `baud` (opcional): `serialBaud` (ver `reference/common`).
- `bits` (opcional): `serialBits` (ver `reference/common`).
- `parity` (opcional): `serialParity` (ver `reference/common`).
- `stop` (opcional): `serialStop` (ver `reference/common`).
- `end` (opcional): `serialEnd` (ver `reference/common`).
- `request` (opcional): `serialRequest` (ver `reference/common`).
- `prefix` (opcional): `serialPrefix` (ver `reference/common`).
- `decimal` (opcional): `decimalMark` (ver `reference/common`).
- `expires` (opcional): `expires` (ver `reference/common`).

## Reglas por caso

- Cuando `base` es `text`:
  - no se permite: `min`, `options`, `decimals`
  - `max`: entero, al menos 1
- Cuando `base` es `choice`:
  - A choice built on top of the base needs its options. The base type itself (id base.choice, the file that registers the screen code of the choice type) has none: each field declares its own.
  - no se permite: `min`, `max`, `pattern`, `decimals`
  - Cuando `id` no patrón `^base\.`:
    - debe traer `options`
- Cuando `base` es `integer`:
  - no se permite: `pattern`, `options`, `decimals`
  - `min`: entero
  - `max`: entero
- Cuando `base` es `decimal`:
  - no se permite: `pattern`, `options`
- Cuando `base` es uno de `date`, `datetime`, `boolean`, `relation`, `multi_relation`:
  - no se permite: `min`, `max`, `pattern`, `options`, `decimals`
- Cuando `base` es `currency`:
  - no se permite: `pattern`, `options`, `decimals`
- Cuando `base` es uno de `code`, `location`, `nfc`, `link`:
  - no se permite: `min`, `max`, `pattern`, `options`, `decimals`
- Cuando `base` es uno de `file`, `photo`, `video`, `audio`, `scan`, `reading`, `bluetooth`, `serial`:
  - no se permite: `min`, `max`, `pattern`, `options`, `decimals`
- A menos que `base` es `code`:
  - no se permite: `formats`
- A menos que `base` es `nfc`:
  - no se permite: `lock`
- A menos que `base` es uno de `photo`, `video`, `audio`, `scan`:
  - no se permite: `max_mb`
- A menos que `base` es uno de `video`, `audio`:
  - no se permite: `max_seconds`
- A menos que `base` es uno de `photo`, `scan`:
  - no se permite: `max_count`
- A menos que `base` es `file`:
  - no se permite: `accept`
- Cuando `base` es `scan`:
  - `mode`: uno de `space`, `object`
  - Cuando `id` no patrón `^base\.`:
    - debe traer `mode`
- Si no:
  - Cuando `base` es uno de `bluetooth`, `serial`:
    - `mode`: uno de `read`, `listen`
- Cuando `base` es `reading`:
  - Cuando `id` no patrón `^base\.`:
    - debe traer `measure`
- Si no:
  - no se permite: `measure`
- Cuando `base` es `bluetooth`:
  - `format`: `bluetoothFormat` (ver `reference/common`)
  - Cuando `id` no patrón `^base\.`:
    - debe traer `service`, `characteristic`, `mode`, `format`
- Si no:
  - no se permite: `service`, `characteristic`, `byte_order`, `offset`
- Cuando `base` es `serial`:
  - `format`: `serialFormat` (ver `reference/common`)
  - Cuando `id` no patrón `^base\.`:
    - debe traer `transport`, `mode`, `format`
- Si no:
  - no se permite: `transport`, `vid`, `pid`, `baud`, `bits`, `parity`, `stop`, `end`, `request`, `prefix`, `decimal`
- A menos que `base` es uno de `bluetooth`, `serial`:
  - no se permite: `format`, `scale`, `unit`, `device`
- A menos que `base` es `date`:
  - no se permite: `expires`
