# Referencia: el átomo query

Generada de `base/schemas/query.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Query atom (app/queries/<name>.json, SQL inline or in <name>.sql next to it)

A single read-only SQL statement with typed parameters. The app's own code never touches the database: it asks the engine to run a query atom, and the engine runs it inside a read-only transaction on a database connection opened with the role of the caller's group (the ai group, also for the app page; never an administrator connection, so the SQL has no higher role to return to and a denied field cannot be read), with a time limit and a row and byte cap. Functions that run SQL built on the fly (query_to_xml, table_to_xml, cursor_to_xml and the like) are revoked from public in every app database. On registration the engine prepares the statement, also on an ai connection: anything that is not a single read is rejected with its file (rule sql_not_single_read), and the engine records the result columns with their types and the tables the query reads (shown by GET .../atoms). Parameters bind positionally: $1 is params[0], $2 is params[1], and so on.

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `query`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`).
- `title` (obligatoria): `localizedTitle` (ver `reference/common`).
- `description` (opcional): `localizedDescription` (ver `reference/common`).
- `sql` (opcional): texto, al menos 1 caracteres. The statement (PostgreSQL dialect), referencing tables of the app's data schema by name.
- `sql_file` (opcional): texto, patrón `^[a-z][a-z0-9_]{0,40}\.sql$`. Name of a .sql file in the same folder holding the statement. Use either sql or sql_file.
- `params` (opcional): lista de `param` (abajo), a lo más 65535 elementos.
- `max_rows` (opcional): entero, de 1 a 9007199254740991. Optional lower cap for this query. The effective app limit query_max_rows always applies. Rows beyond it are dropped and the result says truncated: true.
- `source` (opcional): `atomId` (ver `reference/common`). Added within v1 (capability sources): the source atom (an external database) this query reads live, by id, instead of the app's own data. It must exist (engine check, rule unknown_reference). Such a query is not prepared against the app database: the engine prepares and runs it on the source, read-only, once the owner connected it. Running it needs both the query and the source granted.
- `suggested_grants` (opcional): `suggestedGrants` (ver `reference/common`).

## Reglas por caso

- Exactamente una de estas formas: `sql` o `sql_file`

## Partes usadas arriba

### param

#### Propiedades

- `name` (obligatoria): `name` (ver `reference/common`).
- `type` (obligatoria): uno de `text`, `integer`, `decimal`, `boolean`, `date`, `datetime`. Parameter type. A relation id is an integer.
- `required` (opcional): true o false. Default false; a missing optional parameter binds its default, or SQL NULL.
- `default` (opcional): texto o número o true o false. Must match the parameter type (engine check, rule invalid_default).
- `description` (opcional): `localizedDescription` (ver `reference/common`).
