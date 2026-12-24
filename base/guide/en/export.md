# Export, print and save a PDF

"I want this in Excel." Nobody asks you for code: the base already has the buttons. What you do is declare which
queries a screen of your own may export; what the **person** does is press Export, if they have the permission.

## The permission

Exporting is an action of its own, `action:app.tasks.export`, **apart from viewing**, and it also covers printing and
saving a PDF.

- The owner and `admins` always have it, over what they see on the app page.
- A group of people has it only if the person grants that action on the engine's Permissions screen: granting the app or
  the screen does not bring it. No file can suggest it: a suggestion is only for the AI.
- **The AI never exports, prints or saves a PDF**, whatever it was granted. There is no tool for it. If the person asks
  you to export something, tell them where the button is.

What goes out is never more than that person sees: the engine writes the file with their rows and their columns. A denied
field is not in it, and a text that looks like a formula goes out as text.

## A list

Nothing to declare. Every capture screen shows **Export** to whoever may: CSV or Excel with **all** the rows of the
current search, filters and order (not a page), only the columns of the list that they see, with their titles,
those brought from another screen included and files by their name; in Arabic the sheet goes right to left. With zero
rows the file has its headings and the app says so. From the window of VillApps the file goes to the Downloads folder; in
the window of **another person's app** a dialog of the system asks where to save it, every time.

## A report

Name in `exports`, in its `screen.json`, the queries that may go out, as `app.task_report` does in `reports.md`. The base
adds the buttons by itself:

- on the report: save as PDF, print and, for its indicators, their data;
- on each piece: its data in CSV and Excel and, in a chart, its PNG image.

A query that is not in `exports` is refused (`export_query_not_listed`). A report without `exports` still prints, saves
a PDF and gives its PNGs. A query goes out **whole**, without `max_rows` nor the cap of rows of a query; a piece that is
withheld or with an error has nothing to export, nor does the report menu offer it; a chart that could not be drawn, or is being
read with other filters, has no PNG. A chart of your own has PNG if it draws an `<svg>` with `svgRef`
(`own-chart.md`).

## A view of your own

Its screen names the queries in `exports` too (`own-view.md` does it), and the view puts the button:

```tsx file=app/screens/risk_board/ExportTasks.tsx
import { ExportMenu, useExport, useT } from '@villapps/base'

export function ExportTasks({ status }: { status: string }) {
  const t = useT()
  const exp = useExport()
  // Without the permission, or if the screen does not name the query, the menu has nothing and is not drawn.
  const choices = exp.canExportQuery('app.tasks_by_risk')
    ? exp.formats.map((format) => ({
        key: format,
        label: t(`export.${format}`),
        run: () => exp.exportQuery('app.tasks_by_risk', { format, params: { status } }),
      }))
    : []
  return <ExportMenu label={t('export.title')} choices={choices} />
}
```

- `useExport(screen?)` gives `ready`, `allowed`, `formats`, `canExportQuery(id)`, `canPrint`, `canSaveImages`, `error` and
  what asks: `exportQuery`, `exportList` (of a capture screen: `useExport('app.tasks')`), `print`, `pdf` and
  `saveImage(svg, title)`. `ExportMenu` runs a choice and says what went out, or why not; on your own, catch the
  `ExportError` (its `rule` and its message).
- The PDF asks the engine again once the place is chosen. One export at a time per person and app (`export_busy`).
- **Do not build files with the rows of a `useQuery`**: that skips the person's export permission, is cut at the caps of
  the query and leaves formulas unprotected.
- PDF and printing belong to the window of the app (`canPrint`): there they always open a dialog of the system, and the
  person accepts. In a browser (`npm run dev` outside VillApps) they are not offered. `window.print()` does not replace
  them. Images are not saved from another person's app (`canSaveImages`).

## When it is refused

| Rule | What it means |
|---|---|
| `denied` | the group lacks `action:<screen>.export`, or a field or query it asked for: the error names it |
| `export_query_not_listed` | add the query to `exports` of that screen |
| `export_too_large` | over `export_max_bytes` (64 MiB by default, `limits.md`): nothing is saved |
| `export_excel_rows`, `export_excel_columns`, `export_excel_characters` | Excel does not hold it: CSV, or filter |
| `export_timeout` | it took over `export_timeout_seconds` (60) or, in a query with a source, `query_timeout_ms`: filter, or raise it in `limits.md` |
| `export_busy` | one of yours is already under way in that app, or several at once: in a moment |
| `no_window`, `background`, `window_busy`, `cancelled` | it asks for the window of the app; or it is in the background, busy, or the person closed the dialog |
