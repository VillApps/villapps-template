# Reference: the tool atom

Generated from `base/schemas/tool.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Tool atom (app/tools/<name>.json)

A tool for the AI. In v1.0 a tool runs one query atom; added within v1 (capability functions), it may run an action with code instead (function, exactly one of query and function): the engine publishes it as an MCP tool named "<origin>_<name>" (for app.project_summary: app_project_summary), with the description below and an input schema derived from the query parameters (rule in mcp-tools.json). It is listed only to a caller that is granted both the tool and its query (or its function, and only while the owner has that function approved).

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `tool`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`).
- `description` (required): `localizedDescription` (see `reference/common`). What the tool does and when to use it, written for an AI. Sent as the MCP tool description in the app language.
- `query` (optional): `atomId` (see `reference/common`). The query atom this tool runs.
- `function` (optional): `atomId` (see `reference/common`). Added within v1: the action with code (function atom) this tool runs, by id, instead of a query. Its input schema is the function's input.
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Rules by case

- When `function` is present:
  - not allowed: `query`
- Otherwise:
  - must have `query`
