# Referencia: el átomo source

Generada de `base/schemas/source.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Source atom, an external database read live (app/sources/<name>/source.json)

Added within v1 (capability sources). A PostgreSQL database that is not the app's, read live and only read: there is no key to ask for anything else. This file only declares where it is; the owner connects it on an engine screen (types the password, chooses the client certificate or accepts the entry without a password) and the engine tests it before saving. The connection is bound to host:port:database:user and to auth: changing any of them sends it back to pending connection. No secret is ever written in this file, neither in its own key nor inside a text (engine check, rule source_secret_in_file; its message never repeats the value; best effort, not proof that a text has none). A query atom names it in its source. Reference source:<id>.

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `source`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`). Former ids. Grants follow the rename like any atom's.
- `title` (obligatoria): `localizedTitle` (ver `reference/common`).
- `description` (opcional): `localizedDescription` (ver `reference/common`).
- `type` (obligatoria): exactamente `postgres`.
- `host` (obligatoria): texto, de 1 a 253 caracteres, patrón `^[a-zA-Z0-9_][a-zA-Z0-9._-]*$`. Name or IPv4 address of the server, nothing else (no scheme, user or port). localhost and 127.0.0.0/8 are local; anything else is remote and always TLS with the server verified. The engine's own cluster is refused when connecting.
- `port` (opcional): entero, de 1 a 65535. Default 5432.
- `database` (obligatoria): texto, patrón `^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,62}$`.
- `user` (obligatoria): texto, de 1 a 63 caracteres, patrón `^[^\u0000-\u001f\u007f:/\\=;?&]+$`. The account of the database, read-only there. Free text for cloud accounts (groups with spaces, #EXT#), never with a colon, a slash or an equals sign.
- `auth` (obligatoria): objeto. How it enters; what it enters with is never here. password: the owner types it (or accepts the entry without one). client_certificate: the owner chooses the certificate and its key on the engine screen (a password is optional). cloud_token: a token that the cloud's own tool, already installed and signed in on the owner's machine, gives the engine each time; it lives only in memory. client_certificate and cloud_token need a remote host (engine check, rule source_auth_needs_remote).
  - `method` (obligatoria): uno de `password`, `client_certificate`, `cloud_token`.
  - `provider` (opcional): uno de `aws`, `google`, `azure`.
  - `region` (opcional): texto, a lo más 40 caracteres, patrón `^[a-z]{2}(-[a-z]+)+-[0-9]$`. aws only. Default: the one in an *.<region>.rds.amazonaws.com host.
  - `profile` (opcional): texto, patrón `^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$`. aws only: the profile of the aws tool. Default: its default one.
  - Cuando `method` es `cloud_token`:
    - debe traer `provider`
  - Si no:
    - no se permite: `provider`, `region`, `profile`
  - A menos que `provider` es `aws`:
    - no se permite: `region`, `profile`
- `suggested_grants` (opcional): `suggestedGrants` (ver `reference/common`).

## Reglas por caso

- Cuando `auth.provider` es `aws`:
  - `user`: texto, patrón `^[A-Za-z0-9_][A-Za-z0-9_.@+-]{0,62}$`
