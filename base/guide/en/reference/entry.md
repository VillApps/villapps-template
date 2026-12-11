# Reference: the entry atom

Generated from `base/schemas/entry.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Entry atom (app/entries/<name>.json)

Added within v1 (capability entries). An entry from the internet: what someone without an account (mode form) or another system (mode hook) may write into one capture screen through a link, and nothing else. This file declares the screen and the fields; it never grants anything and opens nothing by itself: a person with the grant entry:<id> creates each link (entries.yaml), and what arrives through it is written by a database role that can insert (or, for a link tied to a record, update) only these columns and read none of them. An entry never reads. Served by an engine in server mode. Engine checks: the screen is a capture screen that allows the write (rule unknown_reference, for the write with target action:<screen>.<create|edit>), every field exists there by its current name (unknown_reference, target field:<screen>.<name>) and is of a type text, choice, integer, decimal, date, datetime or boolean (entry_field_not_allowed: no relation, multi_relation nor field-type atom), and an entry that creates declares every required field of the screen that has no default (entry_missing_required). Reference entry:<id>.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `entry`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`). What the entry is for. In mode form it is the title of the page that opens with the link, for someone outside the app.
- `description` (optional): `localizedDescription` (see `reference/common`). Longer explanation for the people of the app. Never shown outside.
- `mode` (required): one of `form`, `hook`. form: a person fills a form in a browser, which encrypts it for the link's key before sending. hook: another system sends a signed notice (an HTTP POST with a JSON body).
- `screen` (required): `atomId` (see `reference/common`). The capture screen it writes to.
- `writes` (optional): one of `create`, `update`. create (default): a new record. update: the record the link was created for (mode form only).
- `fields` (optional): list of `fieldName` (see `reference/common`), from 1 to 60 items, no repeats. Mode form: the fields of the screen the form asks for, in order.
- `intro` (optional): `intro` (below). Mode form: what the page says before the form.
- `values` (optional): object, keys: `fieldName` (see `reference/common`), → `jsonPointer` (below), at least 1, at most 60. Mode hook: for each field of the screen, where its value is in the JSON body of the notice (JSON Pointer, RFC 6901). A pointer that finds nothing, or null, leaves the field without a value. Text also takes a number or a boolean; a number also takes numeric text; a date takes YYYY-MM-DD or the first ten characters of an RFC 3339 time; a datetime takes an RFC 3339 time or whole seconds since 1970.
- `signature` (optional): `signature` (below). Mode hook: how the other system signs its notices. The engine checks the signature with the secret the owner typed on an engine screen (setEntrySecret); a notice without it or with another one writes nothing.
- `expires` (optional): text, pattern `^(([1-9][0-9]{0,2}|[1-7][0-9]{3}|8[0-6][0-9]{2}|87[0-5][0-9]|8760)h|([1-9][0-9]?|[12][0-9]{2}|3[0-5][0-9]|36[0-5])d)$`. How long a link lives, in hours (h) or days (d): from 1h to 365d. Default 7d in mode form, 365d in mode hook.
- `uses` (optional): integer, from 1 to 100000. Mode form: how many times a link may be used. Default 1. A hook has no cap (its limit_per_hour bounds it): anyone with the address could spend it with unsigned notices.
- `limit_per_hour` (optional): integer, from 1 to 1000. How many sendings per hour a link takes. Default 20 in mode form, 600 in mode hook.
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Rules by case

- When `mode` is `hook`:
  - must have `values`, `signature`
  - not allowed: `fields`, `intro`, `uses`
  - `writes`: exactly `create`
- Otherwise:
  - must have `fields`
  - not allowed: `values`, `signature`

## Parts used above

### intro

Text up to 500 characters: a plain string in the app language, or a map from language tag to text. text, from 1 to 500 characters or object, keys: `languageTag` (see `reference/common`), → text, from 1 to 500 characters, at least 1.

### jsonPointer

text, at most 300 characters, pattern `^(/([^~/]|~[01])*)+$`.

### signature

#### Properties

- `scheme` (required): one of `hmac-sha256`, `stripe`. hmac-sha256: HMAC-SHA256 of the raw body, in a header. stripe: the Stripe-Signature header (t=...,v1=...), over the time and the body, at most 300 seconds old when it arrived.
- `header` (optional): text, pattern `^[a-z][a-z0-9-]{0,62}$`. The header with the signature, in lower case.
- `encoding` (optional): one of `hex`, `base64`. How the signature is written. Default hex.
- `prefix` (optional): text, from 1 to 40 characters. Text before the signature in the header, e.g. sha256=.

#### Rules by case

- When `scheme` is `hmac-sha256`:
  - must have `header`
- Otherwise:
  - not allowed: `header`, `encoding`, `prefix`
