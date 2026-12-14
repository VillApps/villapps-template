# What the base does for a report

What a report does by itself (permissions, errors, export, phone) and how to go beyond it; part of `reports.md`.

A report is a screen with `"view": "custom"` and, next to it, a `report.ts` that exports `defineReport({ … })` from
`@villapps/base`; each piece reads a query atom that summarises in its own SQL (`reports.md`).

- **What is not shared is not shown.** If the person keeps from the AI a field that a query reads, every piece
  (indicator, chart, table or grouped view) over that query says "Withheld" with the field, never a 0 or an empty chart; the rest of the report works. When
  the person shares it again, the figures appear by themselves.
- **One query, one permission.** Every piece over a query is withheld together when one field it reads is. Put a field
  the person may keep (a cost, a salary) in a query of its own: the rest of the report keeps working without it.
- **Problems in words, in their place.** A column the query does not return, an `order` that is not a series, an
  unknown type or an option out of range (a `limit` of 0, a `period` like `"2026-13"`, `bins` of 1) is said in its
  card, naming it; the other cards keep working. An unknown `currency` or a `layout` that names a chart that does not
  exist, repeats one or leaves one out is said on the report.
- **Signals, not invented numbers.** A total of zero, a goal of zero, a value that is not a number or a cycle in a
  sankey is said under its chart.
- **Its export buttons.** PDF, print, the data of each piece of the queries in `exports` and the PNG of each chart, for
  whoever may export: `export.md`.
- **On the phone too**, from the published page, without exporting or printing: `own-view-phone.md`.
- **One read per query.** Pieces over the same query and parameters share one read.

A chart type the base does not bring is a folder of your own: `own-chart.md`. To put a report inside a view of your own,
`<Report report={…} />` from `@villapps/base` draws the same thing; `actions` and `pieceActions` are the slots
where you put buttons next to the title of the report and of each piece (they receive its query, its parameters and, in
a chart, its `svg`).
