# Referencia: el átomo entry

Generada de `base/schemas/entry.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Entry atom (app/entries/<name>.json)

Added within v1 (capability entries). An entry from the internet: what someone without an account (mode form) or another system (mode hook) may write into one capture screen through a link, and nothing else. This file declares the screen and the fields; it never grants anything and opens nothing by itself: a person with the grant entry:<id> creates each link (entries.yaml), and what arrives through it is written by a database role that can insert (or, for a link tied to a record, update) only these columns and read none of them. An entry never reads. Served by an engine in server mode. Engine checks: the screen is a capture screen that allows the write (rule unknown_reference, for the write with target action:<screen>.<create|edit>), every field exists there by its current name (unknown_reference, target field:<screen>.<name>) and is of a type text, choice, integer, decimal, date, datetime or boolean (entry_field_not_allowed: no relation, multi_relation nor field-type atom), and an entry that creates declares every required field of the screen that has no default (entry_missing_required). Reference entry:<id>.

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `entry`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`).
- `title` (obligatoria): `localizedTitle` (ver `reference/common`). What the entry is for. In mode form it is the title of the page that opens with the link, for someone outside the app.
- `description` (opcional): `localizedDescription` (ver `reference/common`). Longer explanation for the people of the app. Never shown outside.
- `mode` (obligatoria): uno de `form`, `hook`. form: a person fills a form in a browser, which encrypts it for the link's key before sending. hook: another system sends a signed notice (an HTTP POST with a JSON body).
- `screen` (obligatoria): `atomId` (ver `reference/common`). The capture screen it writes to.
- `writes` (opcional): uno de `create`, `update`. create (default): a new record. update: the record the link was created for (mode form only).
- `fields` (opcional): lista de `fieldName` (ver `reference/common`), de 1 a 60 elementos, sin repetidos. Mode form: the fields of the screen the form asks for, in order.
- `intro` (opcional): `intro` (abajo). Mode form: what the page says before the form.
- `values` (opcional): objeto, claves: `fieldName` (ver `reference/common`), → `jsonPointer` (abajo), al menos 1, a lo más 60. Mode hook: for each field of the screen, where its value is in the JSON body of the notice (JSON Pointer, RFC 6901). A pointer that finds nothing, or null, leaves the field without a value. Text also takes a number or a boolean; a number also takes numeric text; a date takes YYYY-MM-DD or the first ten characters of an RFC 3339 time; a datetime takes an RFC 3339 time or whole seconds since 1970.
- `signature` (opcional): `signature` (abajo). Mode hook: how the other system signs its notices. The engine checks the signature with the secret the owner typed on an engine screen (setEntrySecret); a notice without it or with another one writes nothing.
- `expires` (opcional): texto, patrón `^(([1-9][0-9]{0,2}|[1-7][0-9]{3}|8[0-6][0-9]{2}|87[0-5][0-9]|8760)h|([1-9][0-9]?|[12][0-9]{2}|3[0-5][0-9]|36[0-5])d)$`. How long a link lives, in hours (h) or days (d): from 1h to 365d. Default 7d in mode form, 365d in mode hook.
- `uses` (opcional): entero, de 1 a 100000. Mode form: how many times a link may be used. Default 1. A hook has no cap (its limit_per_hour bounds it): anyone with the address could spend it with unsigned notices.
- `limit_per_hour` (opcional): entero, de 1 a 1000. How many sendings per hour a link takes. Default 20 in mode form, 600 in mode hook.
- `suggested_grants` (opcional): `suggestedGrants` (ver `reference/common`).

## Reglas por caso

- Cuando `mode` es `hook`:
  - debe traer `values`, `signature`
  - no se permite: `fields`, `intro`, `uses`
  - `writes`: exactamente `create`
- Si no:
  - debe traer `fields`
  - no se permite: `values`, `signature`

## Partes usadas arriba

### intro

Text up to 500 characters: a plain string in the app language, or a map from language tag to text. texto, de 1 a 500 caracteres o objeto, claves: `languageTag` (ver `reference/common`), → texto, de 1 a 500 caracteres, al menos 1.

### jsonPointer

texto, a lo más 300 caracteres, patrón `^(/([^~/]|~[01])*)+$`.

### signature

#### Propiedades

- `scheme` (obligatoria): uno de `hmac-sha256`, `stripe`. hmac-sha256: HMAC-SHA256 of the raw body, in a header. stripe: the Stripe-Signature header (t=...,v1=...), over the time and the body, at most 300 seconds old when it arrived.
- `header` (opcional): texto, patrón `^[a-z][a-z0-9-]{0,62}$`. The header with the signature, in lower case.
- `encoding` (opcional): uno de `hex`, `base64`. How the signature is written. Default hex.
- `prefix` (opcional): texto, de 1 a 40 caracteres. Text before the signature in the header, e.g. sha256=.

#### Reglas por caso

- Cuando `scheme` es `hmac-sha256`:
  - debe traer `header`
- Si no:
  - no se permite: `header`, `encoding`, `prefix`
