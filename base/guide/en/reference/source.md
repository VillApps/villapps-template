# Reference: the source atom

Generated from `base/schemas/source.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Source atom, an external database read live (app/sources/<name>/source.json)

Added within v1 (capability sources). A PostgreSQL database that is not the app's, read live and only read: there is no key to ask for anything else. This file only declares where it is; the owner connects it on an engine screen (types the password, chooses the client certificate or accepts the entry without a password) and the engine tests it before saving. The connection is bound to host:port:database:user and to auth: changing any of them sends it back to pending connection. No secret is ever written in this file, neither in its own key nor inside a text (engine check, rule source_secret_in_file; its message never repeats the value; best effort, not proof that a text has none). A query atom names it in its source. Reference source:<id>.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `source`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`). Former ids. Grants follow the rename like any atom's.
- `title` (required): `localizedTitle` (see `reference/common`).
- `description` (optional): `localizedDescription` (see `reference/common`).
- `type` (required): exactly `postgres`.
- `host` (required): text, from 1 to 253 characters, pattern `^[a-zA-Z0-9_][a-zA-Z0-9._-]*$`. Name or IPv4 address of the server, nothing else (no scheme, user or port). localhost and 127.0.0.0/8 are local; anything else is remote and always TLS with the server verified. The engine's own cluster is refused when connecting.
- `port` (optional): integer, from 1 to 65535. Default 5432.
- `database` (required): text, pattern `^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,62}$`.
- `user` (required): text, from 1 to 63 characters, pattern `^[^\u0000-\u001f\u007f:/\\=;?&]+$`. The account of the database, read-only there. Free text for cloud accounts (groups with spaces, #EXT#), never with a colon, a slash or an equals sign.
- `auth` (required): object. How it enters; what it enters with is never here. password: the owner types it (or accepts the entry without one). client_certificate: the owner chooses the certificate and its key on the engine screen (a password is optional). cloud_token: a token that the cloud's own tool, already installed and signed in on the owner's machine, gives the engine each time; it lives only in memory. client_certificate and cloud_token need a remote host (engine check, rule source_auth_needs_remote).
  - `method` (required): one of `password`, `client_certificate`, `cloud_token`.
  - `provider` (optional): one of `aws`, `google`, `azure`.
  - `region` (optional): text, at most 40 characters, pattern `^[a-z]{2}(-[a-z]+)+-[0-9]$`. aws only. Default: the one in an *.<region>.rds.amazonaws.com host.
  - `profile` (optional): text, pattern `^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$`. aws only: the profile of the aws tool. Default: its default one.
  - When `method` is `cloud_token`:
    - must have `provider`
  - Otherwise:
    - not allowed: `provider`, `region`, `profile`
  - Unless `provider` is `aws`:
    - not allowed: `region`, `profile`
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Rules by case

- When `auth.provider` is `aws`:
  - `user`: text, pattern `^[A-Za-z0-9_][A-Za-z0-9_.@+-]{0,62}$`
