import type { components, LocalizedText, QueryParams } from '../../../sdk'

// A report: indicators and charts over queries (`query` atoms). It is not an atom class: it is declared in code,
// `app/screens/<name>/report.ts` next to a `screen.json` with `"view": "custom"`, and the base finds it by its location.
// The abstractions are indicators with aggregate, filter, format and tone, and the 21 chart types with their options;
// names are in English, like everything in the template (`FROM_TODAY` maps the earlier Spanish name of each type to it).

export type Aggregate = 'sum' | 'avg' | 'max' | 'min' | 'count'
export type NumberFormat = 'currency' | 'number' | 'percent' | 'integer'
/** The four named chart colors; when not declared, the palette assigns a different one to each series. */
export type ChartColor = 'teal' | 'sage' | 'amber' | 'terracotta'
/** Group a date by its hour, day or month (without touching the SQL). */
export type Granularity = 'hour' | 'day' | 'month'
export type ResultColumn = components['schemas']['ResultColumn']

/** Where a piece of the report reads from: the query id (`app.<name>`) and its parameters by name. */
export interface QuerySource {
  query: string
  params?: QueryParams
}

/** An indicator: a figure that summarizes a column of its query. */
export interface Indicator extends QuerySource {
  label: LocalizedText
  column: string
  aggregate: Aggregate
  /** Only the rows that meet this go into the figure. */
  filter?: { column: string; greater_than?: number; less_than?: number; equals?: number | string | boolean }
  format?: NumberFormat
  /** normal (default), good or alert: the card's color. */
  tone?: 'normal' | 'good' | 'alert'
  note?: LocalizedText
}

/** A series of a chart: the `y` column, how it is aggregated for each `x` value and how it looks. */
export interface Series {
  y: string
  /** sum by default. A raw-rows chart (scatter, histogram, box) does not aggregate: it does not take this. */
  aggregate?: Aggregate
  name?: LocalizedText
  color?: ChartColor
  format?: NumberFormat
  /** Only in combo: bar or line, and on which axis. */
  shape?: 'bar' | 'line'
  axis?: 'left' | 'right'
}

/**
 * What is highlighted: the conditions are those of an indicator's filter and all of them must be met. In a chart,
 * without `column` (or with that of `x`) the value of `x` is compared —the query's value, not its label; with
 * `granularity`, the group's key (`2026-10-01`)— and with the `y` of a series, what that series sums in each category.
 * In a table, `column` is any column of the query. If several rules match, the first wins.
 */
export interface HighlightRule {
  column?: string
  equals?: number | string | boolean
  greater_than?: number
  less_than?: number
  /** bad (default), warn or good. */
  tone?: 'bad' | 'warn' | 'good'
  /** Read next to the value: "1,235 · record". */
  note?: LocalizedText
}

interface ChartCommon extends QuerySource {
  title: LocalizedText
  /** Click an element to see the rows that make it up. On by default (gauge and radar do not have it). */
  detail?: boolean
}

/** A waterfall step: an `x` value (as text) or a total `{ total: "<label>" }`. */
export type WaterfallStep = string | number | { total: string }

type Order = string

export interface CategoryChart extends ChartCommon {
  type: 'bar' | 'horizontal_bar' | 'line' | 'area' | 'radar'
  x: string
  series: Series[]
  granularity?: Granularity
  /** true stacks; 'percent' stacks to 100 % (bar, horizontal_bar and area). */
  stack?: boolean | 'percent'
  limit?: number
  /** A column (the `x` or the `y` of a series); with a leading `-`, from highest to lowest. */
  order?: Order
  /** Bars or points that are highlighted (radar does not highlight). */
  highlight?: HighlightRule[]
}
export interface SliceChart extends ChartCommon {
  type: 'pie' | 'donut' | 'funnel'
  x: string
  series: [Series]
  granularity?: Granularity
  limit?: number
  order?: Order
}
export interface ComboChart extends ChartCommon {
  type: 'combo'
  x: string
  /** Each series with its `shape` and its `axis`. */
  series: Array<Series & { shape: 'bar' | 'line'; axis: 'left' | 'right' }>
  granularity?: Granularity
  limit?: number
  order?: Order
  highlight?: HighlightRule[]
}
export interface ScatterChart extends ChartCommon {
  type: 'scatter'
  x: string
  series: Array<Omit<Series, 'aggregate'>>
  limit?: number
  order?: Order
}
export interface GaugeChart extends ChartCommon {
  type: 'gauge'
  series: [Series]
  min: number
  max: number
}
export interface HeatmapChart extends ChartCommon {
  type: 'heatmap'
  x: string
  /** The second dimension. */
  y2: string
  series: [Series]
  limit?: number
  order?: Order
}
export interface WaterfallChart extends ChartCommon {
  type: 'waterfall'
  x: string
  steps: WaterfallStep[]
  /** Draws the first (data) step as a total. */
  start_total?: boolean
  series: [Series & { aggregate?: 'sum' | 'count' }]
}
export interface ParetoChart extends ChartCommon {
  type: 'pareto'
  x: string
  series: [Series & { aggregate?: 'sum' | 'count' }]
  granularity?: Granularity
  /** The N largest; the rest, in an "Others" bar. */
  limit?: number
  /** A line at that cumulative % (1 to 99). */
  mark?: number
}
export interface GoalChart extends ChartCommon {
  type: 'goal'
  x: string
  /** The actual. */
  series: [Series]
  /** The goal, with its own aggregate (if repeated per row, max). */
  goal: { column: string; aggregate: Aggregate; name?: LocalizedText }
  /** One or two, as a % of the goal, from lowest to highest (1 to 200): from the first, amber; from 100, green. */
  bands?: number[]
  limit?: number
  order?: Order
}
export interface HistogramChart extends ChartCommon {
  type: 'histogram'
  series: [Omit<Series, 'aggregate'>]
  /** Equal bins (2 to 100), or `width`; with neither, automatic. */
  bins?: number
  width?: number
}
export interface BoxChart extends ChartCommon {
  type: 'box'
  x?: string
  series: [Omit<Series, 'aggregate'>]
  /** Boxes, up to 50. */
  limit?: number
  order?: Order
}
export interface GanttChart extends ChartCommon {
  type: 'gantt'
  /** The label of each bar; it should identify the task. */
  x: string
  from: string
  to: string
  lane?: string
  category?: string
  colors?: Array<{ value: string; color: ChartColor }>
  limit?: number
}
export interface TreemapChart extends ChartCommon {
  type: 'treemap'
  x: string
  /** One or two levels below `x`. */
  levels: [string] | [string, string]
  series: [Series & { aggregate?: 'sum' | 'count' }]
  limit?: number
}
export interface SankeyChart extends ChartCommon {
  type: 'sankey'
  source: string
  target: string
  series: [Series & { aggregate?: 'sum' | 'count' }]
  limit?: number
}
export interface CalendarChart extends ChartCommon {
  type: 'calendar'
  /** A date column. */
  x: string
  series: [Series & { aggregate?: 'sum' | 'count' | 'avg' }]
  /** A year (2026), a month ("2026-03"), a quarter ("2026-Q3") or two dates; up to 2 years. */
  period?: number | string | [string, string]
}
/** A custom chart type: `app/charts/<name>/Chart.tsx`, declared as `type: "app.<name>"`. */
export interface OwnChart extends ChartCommon {
  type: `app.${string}`
  [option: string]: unknown
}

export type BaseChart =
  | CategoryChart
  | SliceChart
  | ComboChart
  | ScatterChart
  | GaugeChart
  | HeatmapChart
  | WaterfallChart
  | ParetoChart
  | GoalChart
  | HistogramChart
  | BoxChart
  | GanttChart
  | TreemapChart
  | SankeyChart
  | CalendarChart
export type ChartDeclaration = BaseChart | OwnChart

/** The 21 types the base ships with. */
export const BASE_CHART_TYPES = [
  'bar',
  'horizontal_bar',
  'line',
  'area',
  'pie',
  'donut',
  'combo',
  'scatter',
  'radar',
  'gauge',
  'heatmap',
  'funnel',
  'gantt',
  'treemap',
  'sankey',
  'calendar',
  'waterfall',
  'pareto',
  'goal',
  'histogram',
  'box',
] as const
export type BaseChartType = (typeof BASE_CHART_TYPES)[number]

/** The earlier Spanish name of each type, and its name here. */
export const FROM_TODAY: Record<string, BaseChartType> = {
  barras: 'bar',
  barras_horizontales: 'horizontal_bar',
  linea: 'line',
  area: 'area',
  pastel: 'pie',
  dona: 'donut',
  combinada: 'combo',
  dispersion: 'scatter',
  radar: 'radar',
  gauge: 'gauge',
  heatmap: 'heatmap',
  embudo: 'funnel',
  gantt: 'gantt',
  mosaico: 'treemap',
  sankey: 'sankey',
  calendario: 'calendar',
  cascada: 'waterfall',
  pareto: 'pareto',
  meta: 'goal',
  histograma: 'histogram',
  caja: 'box',
}

/** Ready-made periods, counted from the viewer's today. */
export const DATE_PRESETS = [
  'today',
  'yesterday',
  'last_7_days',
  'last_30_days',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
  'this_quarter',
  'last_quarter',
  'this_year',
  'last_year',
] as const
export type DatePreset = (typeof DATE_PRESETS)[number]

interface FilterCommon {
  label: LocalizedText
}
/** A period: two date (or date-time) parameters, both days included. An endpoint left unset does not bound it. */
export interface PeriodFilter extends FilterCommon {
  type: 'period'
  /** The parameter where it starts and the one where it ends. Only one may be given. */
  from?: string
  to?: string
  /** The ready-made periods offered (all by default); `[]` leaves only the two dates. */
  presets?: DatePreset[]
  /** Also allows entering the time (`datetime` parameters). */
  time?: boolean
  default?: DatePreset | { from?: string; to?: string }
}
/** A typed value. `text` arrives as is: if it is "contains", the SQL says so (`ilike '%' || $1 || '%'`). */
export interface ValueFilter extends FilterCommon {
  type: 'text' | 'number' | 'date'
  param: string
  default?: string | number
}
/** Yes, no or all. */
export interface BooleanFilter extends FilterCommon {
  type: 'boolean'
  param: string
  default?: boolean
}
/** One from a list: the one declared in `choices`, or the rows of a query in `options`. */
export interface ChoiceFilter extends FilterCommon {
  type: 'choice'
  param: string
  choices?: Array<string | number | { value: string | number; label: LocalizedText }>
  /** The value column and, if different, the label column. */
  options?: QuerySource & { column: string; label?: string }
  default?: string | number
}
/** A control of the filter bar: what is chosen travels as a parameter to each query of the report that declares it. */
export type ReportFilter = PeriodFilter | ValueFilter | BooleanFilter | ChoiceFilter

/** How a table column is written: a number with its format, or a date with or without time. */
export type CellFormat = NumberFormat | 'date' | 'datetime'
export type Align = 'start' | 'center' | 'end'

export interface TableColumn {
  column: string
  /** By default, the report's `labels`, then the column name. */
  label?: LocalizedText
  format?: CellFormat
  /** By default, figures at the end and everything else at the start. */
  align?: Align
  /** Long text is shown in full, on several lines. */
  wrap?: boolean
}

/** A table: the rows of its query, as they arrive or in the declared order. */
export interface TableDeclaration extends QuerySource {
  title: LocalizedText
  columns: Array<string | TableColumn>
  /** Any column of the query; with a leading `-`, from highest to lowest. Without it, the SQL order. */
  order?: string
  /** Rows shown (20 by default, up to `report_max_rows` of `app/limits.json`, 5000 by default); how many there are in total is stated below. */
  limit?: number
  /** Per column; with `row: true` it tints the whole row. */
  highlight?: TableHighlight[]
  /** A line at the foot. */
  note?: LocalizedText
}
export type TableHighlight = HighlightRule & { column: string; row?: boolean }

export interface GroupedColumn extends TableColumn {
  /** With it, the column is summarized at each level and in the total; without it, it appears only in the rows. */
  aggregate?: Aggregate
  /** The name of a band of `bands`, above the header. */
  band?: string
  /** false: not shown. */
  visible?: boolean
}

/** A grouped view: levels that open and close, subtotals at each one and the grand total. */
export interface GroupedDeclaration extends QuerySource {
  title: LocalizedText
  /** 1 to 5 columns, from the outer level to the inner one. */
  group_by: string[]
  /** Group a date by hour, day or month. */
  granularity?: Record<string, Granularity>
  /** How many levels start open (1 by default; 0, none). */
  open_levels?: number
  columns: GroupedColumn[]
  bands?: Array<{ name: string; label?: LocalizedText; color: ChartColor }>
  /** A column with an aggregate, or one from `group_by`; with a leading `-`, reversed. */
  order?: string
  /** Detail rows (1000 by default, up to `report_max_rows` of `app/limits.json`, 5000 by default); subtotals always cover all of them. */
  limit?: number
  /** false: no detail rows, only groups. */
  detail?: boolean
  /** Over the subtotals and the rows. */
  highlight?: TableHighlight[]
}

export interface ReportDefinition {
  /** The filter bar, shared by all the pieces of the report. */
  filters?: ReportFilter[]
  indicators?: Indicator[]
  charts?: ChartDeclaration[]
  /** Tables, below the charts and full width. */
  tables?: TableDeclaration[]
  /** Grouped views, below the tables and full width. */
  grouped?: GroupedDeclaration[]
  /** Grid rows: each row holds 1 to 3 indexes of `charts`. By default, a single chart takes everything and several go two per row. */
  layout?: number[][]
  /** The visible name of each column (by default, its name in the query). */
  labels?: Record<string, LocalizedText>
  /**
   * The visible name of each value, per column: `{ priority: { urgente_alta: { en: 'Urgent', es: 'Urgente' } } }`.
   * The value is compared as text (`1`, `true`); one that is not named is shown as is. Only what is written changes:
   * filters, `highlight`, `steps`, `colors`, the sort order and the exported data keep using the stored value.
   */
  values?: Record<string, Record<string, LocalizedText>>
  /** ISO 4217 code of the currency for the `currency` format (e.g. "EUR"); without it, the amount goes with two decimals and no symbol. */
  currency?: string
}

/** To declare a report with its types checked: `export default defineReport({ … })`. */
export function defineReport(report: ReportDefinition): ReportDefinition {
  return report
}

/** What a click on a chart selects: what it is and which rows of the query make it up. */
export interface Selection {
  label: string
  match: (row: Record<string, unknown>) => boolean
}

/** How a value is written in the person's language and zone, and what the shapes need to know about the viewer. */
export interface Formatter {
  /** A number with its format (currency, percentage, integer or number). What is not a number comes out as is. */
  number: (value: number | null | undefined, format?: NumberFormat) => string
  /**
   * A category key: a query value, or a date group if the chart groups by hour, day or month. With `column`, the name
   * the report's `values` gives it (without `granularity`).
   */
  key: (key: string | null, granularity?: Granularity, column?: string) => string
  /** A date (as is) or an instant (in the viewer's zone) from the query. */
  date: (value: string) => string
  /** A query value as the rest of the interface writes it, according to its column's type; with `column`, the name `values` gives it. */
  cell: (value: unknown, type?: ResultColumn['type'], column?: string) => string
  /** The name the report's `values` gives to a value of that column, or `undefined` if it does not name it. */
  name: (column: string, value: unknown) => string | undefined
  /** The visible name of a column. */
  column: (name: string) => string
  /** The text of an atom or of the declaration in the person's language. */
  text: (value: LocalizedText | undefined | null) => string
  language: string
  /** IANA zone of the viewer: instants are grouped by hour, day or month with it. */
  timeZone: string
  /** Today's date (`YYYY-MM-DD`) in that zone. */
  today: string
  /** First day of the calendar week in their language (0 = Sunday). */
  weekStart: number
  /** Order of two category keys in their language (numbers by value; the no-value group last). */
  compare: (a: string | null, b: string | null) => number
  /** The highest `limit` a piece can declare in this app (`report_max_rows` of `app/limits.json`, 5000 by default). */
  maxRows: number
}

/** What the `Chart.tsx` of a chart type receives, whether from the base or custom. */
export interface ChartProps<C extends ChartDeclaration = ChartDeclaration> {
  chart: C
  /** The query rows, as objects keyed by column name. */
  rows: Array<Record<string, unknown>>
  columns: ResultColumn[]
  format: Formatter
  /** If the chart opens the detail view, it calls this with what was chosen. */
  onSelect?: (selection: Selection) => void
  /** A custom type that draws an SVG hands it over here (`<svg ref={svgRef}>`): it is what gets exported as an image. */
  svgRef?: (svg: SVGSVGElement | null) => void
}

/**
 * The state of a piece of the report. `failed`: the data arrived and the chart could not be drawn (there is no image to
 * export). With `loading`, `withheld` and `error` there is no data to export.
 */
export type PieceStatus = 'loading' | 'ready' | 'empty' | 'withheld' | 'error' | 'missing' | 'truncated' | 'failed'

/** What the actions slot of a piece receives (`pieceActions` of `<Report>`). */
export interface PieceContext {
  kind: 'indicator' | 'chart' | 'table' | 'grouped'
  /** Its position in the declaration (`charts[index]`…). */
  index: number
  title: string
  query: string
  /** The parameters it was read with, with the filters already applied. */
  params: QueryParams | undefined
  status: PieceStatus
  /** It is being read with other filters: what is drawn is still the previous result. */
  stale: boolean
  /** The drawing of the chart being viewed; `null` if there is none (still loading, failed, or not an SVG). */
  svg: SVGSVGElement | null
}

/** What the report's actions slot receives (`actions` of `<Report>`). */
export interface ReportActionContext {
  report: ReportDefinition
  title: string
  /** Each piece with its query and its parameters, with the filters already applied. */
  pieces: Array<Pick<PieceContext, 'kind' | 'index' | 'title' | 'query' | 'params' | 'status'>>
}
