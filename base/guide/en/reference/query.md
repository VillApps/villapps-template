# Reference: the query atom

Generated from `base/schemas/query.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Query atom (app/queries/<name>.json, SQL inline or in <name>.sql next to it)

A single read-only SQL statement with typed parameters. The app's own code never touches the database: it asks the engine to run a query atom, and the engine runs it inside a read-only transaction on a database connection opened with the role of the caller's group (the ai group, also for the app page; never an administrator connection, so the SQL has no higher role to return to and a denied field cannot be read), with a time limit and a row and byte cap. Functions that run SQL built on the fly (query_to_xml, table_to_xml, cursor_to_xml and the like) are revoked from public in every app database. On registration the engine prepares the statement, also on an ai connection: anything that is not a single read is rejected with its file (rule sql_not_single_read), and the engine records the result columns with their types and the tables the query reads (shown by GET .../atoms). Parameters bind positionally: $1 is params[0], $2 is params[1], and so on.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `query`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`).
- `description` (optional): `localizedDescription` (see `reference/common`).
- `sql` (optional): text, from 1 to 100000 characters. The statement (PostgreSQL dialect), referencing tables of the app's data schema by name.
- `sql_file` (optional): text, pattern `^[a-z][a-z0-9_]{0,40}\.sql$`. Name of a .sql file in the same folder holding the statement. Use either sql or sql_file.
- `params` (optional): list of `param` (below), at most 20 items.
- `max_rows` (optional): integer, from 1 to 100000. Row cap for this query; never above the engine cap announced by GET /v1 (limits.query_max_rows). Rows beyond it are dropped and the result says truncated: true.
- `source` (optional): `atomId` (see `reference/common`). Added within v1 (capability sources): the source atom (an external database) this query reads live, by id, instead of the app's own data. It must exist (engine check, rule unknown_reference). Such a query is not prepared against the app database: the engine prepares and runs it on the source, read-only, once the owner connected it. Running it needs both the query and the source granted.
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Rules by case

- Exactly one of these forms: `sql` or `sql_file`

## Parts used above

### param

#### Properties

- `name` (required): `name` (see `reference/common`).
- `type` (required): one of `text`, `integer`, `decimal`, `boolean`, `date`, `datetime`. Parameter type. A relation id is an integer.
- `required` (optional): true or false. Default false; a missing optional parameter binds its default, or SQL NULL.
- `default` (optional): text or number or true or false. Must match the parameter type (engine check, rule invalid_default).
- `description` (optional): `localizedDescription` (see `reference/common`).
