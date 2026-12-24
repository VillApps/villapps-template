# Charts of a report

What each of the 21 chart types needs, and the options of a chart and of the whole report; part of `reports.md`.

A report is a screen with `"view": "custom"` and, next to it, a `report.ts` that exports `defineReport({ … })` from
`@villapps/base`; each piece reads a query atom that summarises in its own SQL (`reports.md`).

## Types

Every chart has `query` (and `params`), `type` and `title`; most have `x` (the column it groups by) and `series`
(1 to 8): `{ y, aggregate, name, color, format }`, with `aggregate` as in indicators (default `sum`) and `color` one of
`teal`, `sage`, `amber` or `terracotta` (without it the palette picks one per series).

| `type` | Needs | Notes |
|---|---|---|
| `bar`, `horizontal_bar` | `x` + series | `stack: true` stacks; `stack: 'percent'` stacks to 100 % |
| `line`, `area` | `x` + series | `area` takes `stack` too |
| `pie`, `donut`, `funnel` | `x` + ONE series | largest first |
| `combo` | `x` + series with `shape` (`bar`/`line`) and `axis` (`left`/`right`) | two axes |
| `scatter` | numeric `x` + series without `aggregate` | one point per row |
| `radar` | `x` + series | one axis per value of `x` |
| `gauge` | `min` + `max` + ONE series; no `x` | a single value |
| `heatmap` | `x` + `y2` + ONE series | a cell per pair |
| `waterfall` | `x` + `steps` + ONE series (`sum`/`count`) | `steps`: values of `x` and `{ total: "<label>" }` |
| `pareto` | `x` + ONE series (`sum`/`count`) | largest first + cumulative %; `limit` = the N largest + Others; `mark` (1 to 99) |
| `goal` | `x` + `goal: { column, aggregate }` + ONE series | progress against the goal; `bands` (one or two, in % of the goal) |
| `histogram` | ONE series without `aggregate`; no `x` | `bins` (2 to 100) or `width`; without them, automatic |
| `box` | ONE series without `aggregate`; `x` optional | median, quartiles, whiskers at 1.5 × IQR and outliers; up to 50 boxes |
| `gantt` | `x` + `from` + `to` (dates); no `series` | `lane` and `category` optional; `colors: [{ value, color }]` |
| `treemap` | `x` + `levels` (1 or 2) + ONE series (`sum`/`count`) | a click goes one level down |
| `sankey` | `source` + `target` + ONE series (`sum`/`count`); no `x` | the same name on both sides is the same node |
| `calendar` | `x` (a date) + ONE series (`sum`/`count`/`avg`) | one value per day; `period`: `2026`, `"2026-03"`, `"2026-Q3"` or two dates |

## Options

Other options: `granularity` (`hour`, `day` or `month`) groups a date column without touching the SQL (bar,
horizontal_bar, line, area, combo, pareto, pie, donut), in the time zone of the person looking (a `date` stays as it was
stored); `order` names a column (`x` or the `y` of a series, `-` in front for largest first); `limit` caps the
categories (1000 by default, up to `report_max_rows` in `limits.md`; sankey 100 by default; box up to 50); `detail: false` turns off the click that
lists the rows behind a mark (up to 500; gauge and radar have none). The calendar starts the week on the day the
person's language uses.

`highlight` (bar, horizontal_bar, line, area, combo) **highlights** the categories that meet a rule: `{ equals }` looks
at the value of `x`; with `column` (the `y` of a series) `greater_than` and `less_than` work too. `tone` is `bad`
(default), `warn` or `good`, and `note` a short text next to the value. The first rule that is met wins.

To read them better, `bar`, `horizontal_bar`, `line`, `area`, `combo`, `waterfall`, `pareto`, `goal` and `scatter` have
**zoom** (drag over the drawing, Ctrl or ⌘ with the wheel, or its buttons), and the **legend** of the ones with several
series or slices turns each one off and on (not at 100 % nor in gantt). There is nothing to declare.

## Names and layout

On the report: `labels` gives the name shown for each column, `currency` the ISO 4217 code of the `currency` format
(without it, amounts go with two decimals and no symbol), and `layout` the rows of the grid, each with 1 to 3 indexes
of `charts` (default: one chart takes the whole width; several go two by two).

`values` gives the name shown for each stored value, by column: `{ risk: { high: { en: 'High', es: 'Alto' } } }`, for an
option stored as a code. Charts (axes, legends, tooltips and notes), tables, grouped views, the detail of a click and
the options of a `choice` filter read from a query write that name, in the person's language; a value it does not name,
and a date grouped by `granularity`, show as they are. The value is compared as text (`1`, `true`). It only changes
what is written: `highlight`, the `filter` of an indicator, `steps`, `colors`, what a filter sends and the order of
categories and groups keep using the stored value, and so do the data files that are exported (the PDF, print and the
image of a chart do carry the name).
