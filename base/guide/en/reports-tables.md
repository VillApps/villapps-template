# Indicators, tables and grouped views

The options of a figure, a table of rows and a grouped view with subtotals; part of `reports.md`.

A report is a screen with `"view": "custom"` and, next to it, a `report.ts` that exports `defineReport({ … })` from
`@villapps/base`; each piece reads a query atom that summarises in its own SQL (`reports.md`).

## Indicators

| Option | What it does |
|---|---|
| `query`, `params` | The query and its parameters by name. |
| `label` | The name of the figure. |
| `column`, `aggregate` | The column and how it is summed up: `sum`, `avg`, `max`, `min` or `count` (counts values present). |
| `filter` | Only the rows with `{ column, equals }`, `greater_than` or `less_than`. |
| `format` | `number` (default), `integer`, `percent` (the value is already in %) or `currency`. |
| `tone` | `normal`, `good` or `alert`: the colour of the card. |
| `note` | A short line under the figure. |

Without values, a `sum` is 0 and `avg`, `max` or `min` say "No value". A value present that is not a number makes the
figure say "Not a number": it is never skipped. `max` and `min` of a date column give the date.

## Tables and grouped views

`tables` shows rows of a query: `columns` (names, or `{ column, label, format, align, wrap }`, with `format` as in
indicators, `date` or `datetime`), `order` (any column, `-` in front for largest first), `limit` (20 rows by default, up
to `report_max_rows`, 5000 by default; how many there are is said below), `highlight` (rules with `column`; `row: true` tints the row) and `note`, a
line at the foot.

`grouped` gathers rows in levels that open and close, with subtotals in each one and the grand total: `group_by` (1 to 5
columns), `granularity` per date column, `open_levels` (levels open at the start, 1 by default), `columns` (like those
of a table, plus `aggregate` to sum it up, `band` and `visible`), `bands` (`{ name, label, color }`, over the header),
`order` (a column with an aggregate or one of `group_by`), `limit` (detail rows: 1000 by default, up to `report_max_rows`; subtotals
always count them all), `detail: false` and `highlight`. Each header sorts with a click. A subtotal adds up what arrived
from the query: its caps are the ones the app declares (`limits.md`); if it arrived cut, it says so.
