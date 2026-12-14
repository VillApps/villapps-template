# Filters of a report

The bar of controls that narrows every piece of a report; part of `reports.md`.

A report is a screen with `"view": "custom"` and, next to it, a `report.ts` that exports `defineReport({ … })` from
`@villapps/base`; each piece reads a query atom that summarises in its own SQL (`reports.md`).

`filters` is a bar over the whole report. Each control fills **a parameter that the queries declare**: the base sends
it to every piece whose query has it and, in the others, says that filter does not narrow them. An empty control sends
nothing, so the SQL makes it optional (`$1::date is null or …`). A parameter that no query of the report declares is
said on the report.

| `type` | Options | Notes |
|---|---|---|
| `period` | `from`, `to` (parameters; one is enough), `presets`, `time`, `default` | Both days are included. Without `presets` the twelve named periods are offered (`today`, `yesterday`, `last_7_days`, `last_30_days`, `this_week`, `last_week`, `this_month`, `last_month`, `this_quarter`, `last_quarter`, `this_year`, `last_year`); `[]` leaves only the dates. On a `datetime` parameter it runs from the start of the first day to the last instant of the last one, in the time zone of the person looking. |
| `choice` | `param` + `choices` or `options: { query, column, label }`, `default` | One of a declared list, or of the rows of a query. |
| `text`, `number`, `date` | `param`, `default` | What is typed applies when typing stops or with Enter. `text` arrives as it is. |
| `boolean` | `param`, `default` | Yes, no or all. |
