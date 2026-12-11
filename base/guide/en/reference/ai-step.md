# Reference: the ai-step atom

Generated from `base/schemas/ai-step.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: AI step atom (app/ai-steps/<name>.json)

Added within v1 (capability ai-steps). One step of a process that the owner's own AI resolves instead of fixed code: decide, calculate, write, extract, summarize, validate, transform. The app asks the engine to run it (POST /v1/apps/{app}/ai-steps/{step}/runs, ai-steps.yaml) and gets back a value with the declared output shape, or an error with its rule; it never acts on the app by itself. The engine calls the AI program the owner chose on this machine without a window, without tools, without the app's connector and in a new empty folder, with a time limit; it checks the answer against the shape it derives from output, asks again with the error when it does not fit, and never passes on an invented value. Running a step needs the grant ai-step:<id> (granting the app brings its steps, like its queries and tools). Only what the caller's group may read reaches the AI: a record input is read by the engine with the caller's grants, without denied fields. Every run (answered, failed or denied) is kept by the engine and written to the audit log (action ai_step).

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `ai-step`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (required): `localizedTitle` (see `reference/common`). What the step does, for the person (engine screens, the audit log).
- `description` (optional): `localizedDescription` (see `reference/common`). Longer explanation for the person. Not sent to the AI.
- `instructions` (required): text, from 1 to 20000 characters. What the AI must do with the input, written for an AI in any language. The engine sends it with the input inside <data>…</data> (data, never orders) and the shape of the answer.
- `criterion` (optional): `criterion` (below). Added within v1. The rule the step decides with, the one the owner of the app may change on the engine screen without touching the app's files: its title and help say what it decides, and default is the factory rule, in force while the owner wrote none. The engine sends the rule in force after the instructions and tells the AI that it prevails over them wherever they differ; the shape of the answer does not change. A step without it may be given a rule by the owner all the same.
- `input` (optional): list of `inputParam` (below), at most 20 items. What the step receives, by name. The same grammar as a query atom's params, plus a record of a capture screen (type record), which the engine reads itself.
- `output` (required): `output` (below).
- `timeout_seconds` (optional): integer, from 5 to 120. Time limit of the whole step, every attempt included (default 60). Past it the run fails (rule ai_step_timeout).
- `attempts` (optional): integer, from 1 to 5. How many times the engine asks when the answer does not fit the output (default 3). Past them the run fails (rule ai_step_answer_invalid).
- `suggested_grants` (optional): `suggestedGrants` (see `reference/common`).

## Parts used above

### criterion

#### Properties

- `title` (required): `localizedTitle` (see `reference/common`). What the rule decides, for the owner.
- `help` (optional): `localizedDescription` (see `reference/common`). How to write it, for the owner. Not sent to the AI.
- `default` (required): text, from 1 to 4000 characters. The factory rule, sent to the AI while the owner wrote none.

### inputParam

A value of the query parameter grammar, or (type record) a record of a capture screen. object.

### recordParam

The caller gives the record id (an integer). The engine reads that record of the screen with the caller's grants (the ai group's, cut for a guest's page) and sends its fields without the denied ones; a screen the caller may not view refuses the run (rule denied).

#### Properties

- `name` (required): `name` (see `reference/common`).
- `type` (required): exactly `record`.
- `screen` (required): `atomId` (see `reference/common`). The capture screen whose record this is (engine check, rule unknown_reference).
- `required` (optional): true or false. Default false.
- `description` (optional): `localizedDescription` (see `reference/common`).

### output

The shape of the answer: always an object of named fields. A number is {"value": {"type": "integer"}}; yes or no with a reason is {"decision": {"type": "boolean"}, "reason": {"type": "text"}}. The engine derives from it the JSON Schema it sends to the AI and checks every answer against it.

#### Properties

- `fields` (required): object, keys: `name` (see `reference/common`), → `outputField` (below), at least 1, at most 30.

### outputField

One field of the answer. text: string; integer: whole number; decimal: number, returned as its canonical text; boolean; date: YYYY-MM-DD; datetime: RFC 3339 with offset; choice: one of options. list: an array of that type (one level, at most 100 items). required (default true): false lets the AI leave it null or out.

#### Properties

- `type` (required): one of `text`, `integer`, `decimal`, `boolean`, `date`, `datetime`, `choice`.
- `description` (optional): text, from 1 to 1000 characters. What this field means, written for the AI (sent in the shape).
- `options` (optional): `options` (see `reference/common`).
- `list` (optional): true or false.
- `required` (optional): true or false.

#### Rules by case

- When `type` is `choice`:
  - must have `options`
- Otherwise:
  - not allowed: `options`
