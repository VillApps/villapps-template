# Referencia: el átomo tool

Generada de `base/schemas/tool.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Tool atom (app/tools/<name>.json)

A tool for the AI. In v1.0 a tool runs one query atom; added within v1 (capability functions), it may run an action with code instead (function, exactly one of query and function): the engine publishes it as an MCP tool named "<origin>_<name>" (for app.project_summary: app_project_summary), with the description below and an input schema derived from the query parameters (rule in mcp-tools.json). It is listed only to a caller that is granted both the tool and its query (or its function, and only while the owner has that function approved).

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `tool`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`).
- `title` (obligatoria): `localizedTitle` (ver `reference/common`).
- `description` (obligatoria): `localizedDescription` (ver `reference/common`). What the tool does and when to use it, written for an AI. Sent as the MCP tool description in the app language.
- `query` (opcional): `atomId` (ver `reference/common`). The query atom this tool runs.
- `function` (opcional): `atomId` (ver `reference/common`). Added within v1: the action with code (function atom) this tool runs, by id, instead of a query. Its input schema is the function's input.
- `suggested_grants` (opcional): `suggestedGrants` (ver `reference/common`).

## Reglas por caso

- Cuando `function` está presente:
  - no se permite: `query`
- Si no:
  - debe traer `query`
