// The only thing `app/` may import from the base: `import { … } from '@villapps/base'`.
// This surface is a contract with the apps: things are added, never removed, and what is already there does not change.

// Interface and atom texts, in the person's language.
export { useI18n, useT } from '../ui/src/i18n/I18n'
export type { Translate } from '../ui/src/i18n/I18n'

// The engine: typed client, state read and change notification.
// `useEngine` gives everything together, counters included, as always; the base reads separately what does not change with every write.
export { useEngineState as useEngine, useChangeVersion } from '../ui/src/engine/EngineContext'
export type { EngineState } from '../ui/src/engine/EngineContext'

// What a custom screen reads: queries (`query` atoms) that keep themselves up to date.
export { useQuery } from '../ui/src/engine/useQuery'
export type { UseQueryResult } from '../ui/src/engine/useQuery'

// AI steps (`app/ai-steps/<name>.json` atoms): `useAiStep()` gives `runAiStep(step, input, context?)`, which
// returns the step's `output` or throws the engine's error with its rule (`aiStepRule`). Outside React, `aiSteps(client, app)`.
export { useAiStep } from '../ui/src/engine/useAiStep'
export { aiSteps, aiStepRule, AI_STEP_RULES } from '../sdk'
export type { AiStepContext, AiStepInput, AiStepRule, AiStepRun, RunAiStep } from '../sdk'

// The engine's write log, paged and kept up to date by itself (the base's activity view uses it the same way).
export { useAudit } from '../ui/src/engine/useAudit'
export type { UseAuditOptions, UseAuditResult } from '../ui/src/engine/useAudit'

// Permissions: what was granted to the AI (and through it to the page), the changes waiting for the person, and the
// engine screens that the page may ask to open (the person decides there; the page never grants or confirms).
export { useGrants, usePendingChanges, useOpenPanel } from '../ui/src/permissions/hooks'
export { PanelButton } from '../ui/src/permissions/PanelButton'
export { EngineErrorNotice } from '../ui/src/permissions/EngineErrorNotice'
export { WithheldField } from '../ui/src/permissions/Withheld'
export { useAtomLabels } from '../ui/src/permissions/labels'
export type { AtomLabels } from '../ui/src/permissions/labels'

// The app's own code: what a custom screen and a custom field type receive.
export type { ViewProps } from '../ui/src/views/ViewHost'
// The custom panel of a capture screen (`panel: true`) is `app/screens/<name>/Panel.tsx`, next to its `screen.json`:
// it appears at the foot of the list and receives `PanelProps` (the screen, the records marked in the list and how to read it again).
export type { PanelProps } from '../ui/src/panels/PanelHost'
export type { FieldEditorProps, FieldCellProps } from '../ui/src/field-types'
export { useRelationOptions, plainText, labelOfRecord } from '../ui/src/relations'
export type { RelationOption } from '../ui/src/relations'

// Reports: indicators and charts over queries. A report is `app/screens/<name>/report.ts` (`defineReport`) next to
// a `screen.json` with `"view": "custom"`, or `<Report report={…} />` inside a custom view. A custom chart type
// is `app/charts/<type>/Chart.tsx` (receives `ChartProps`) and is declared as `type: "app.<type>"`.
export { Report } from '../ui/src/reports/Report'
export type { ReportProps } from '../ui/src/reports/Report'
export { defineReport, BASE_CHART_TYPES, DATE_PRESETS } from '../ui/src/reports/types'
export { aggregate, groupBy, keyOf, toNumber } from '../ui/src/reports/data'
export type {
  Aggregate,
  BaseChartType,
  ChartColor,
  ChartDeclaration,
  ChartProps,
  DatePreset,
  Formatter,
  Granularity,
  GroupedDeclaration,
  HighlightRule,
  Indicator,
  NumberFormat,
  OwnChart,
  PieceContext,
  PieceStatus,
  ReportActionContext,
  ReportDefinition,
  ReportFilter,
  Selection,
  Series,
  TableDeclaration,
} from '../ui/src/reports/types'

// Export, print and save PDF: `useExport()` in a custom view says what its permission allows (`action:<screen>.export`)
// and asks the engine for it (CSV and XLSX) or the window (PDF and print). A report already brings its buttons; `ExportMenu` is the same
// button for your own views. Every request that does not go through throws `ExportError` with its rule.
export { useExport } from '../ui/src/exports/useExport'
export type { UseExport } from '../ui/src/exports/useExport'
export { ExportMenu, ExportDone, ExportProblem } from '../ui/src/exports/ExportMenu'
export type { ExportChoice } from '../ui/src/exports/ExportMenu'
export { ExportError, exportsApi } from '../sdk'
export type { ExportFormat, ExportOutcome, ExportsApi, ListExport, QueryExport, ScreenExport, WindowPrintOptions } from '../sdk'

// Excel and CSV loads (`app/loads/<name>/load.json` atoms): `useLoads()` gives the ones the person can use and how to
// test them, run them and read their runs. The base already brings its screen. Confirming a run is up to the person, in VillApps.
export { useLoads, useLoadRun } from '../ui/src/loads/useLoads'
export type { UseLoads } from '../ui/src/loads/useLoads'
export { loads, loadRule, loadRunEnded } from '../sdk'
export type { Load, LoadCounts, LoadFile, LoadInput, LoadPreview, LoadReject, LoadRejectPage, LoadRun, LoadRunInput, LoadRunState, LoadsApi, LoadSettings, LoadSuggestion, LoadUpload, LoadWarning, Source } from '../sdk'

// The types and errors of the engine's contract.
export { EngineClient, EngineError, isPermissionDenied, permissionDenials } from '../sdk'
export type {
  AtomEntry,
  AtomRef,
  AuditEntry,
  AuditPage,
  CallerGrants,
  Diagnostic,
  EngineRecord,
  FieldRule,
  LicenseStatus,
  LocalizedText,
  Me,
  PersonRef,
  ClientRef,
  Group,
  Person,
  PanelArguments,
  PanelName,
  PendingChange,
  QueryParams,
  QueryResult,
  ReadValue,
  RecordPage,
  RelationValue,
  ScreenDefinition,
  ScreenKeeping,
  WriteValue,
  WriteValues,
} from '../sdk'

// Actions with code (`app/functions/<name>/` atoms): `useFunction()` gives `runAndWait(id, { input })`, which runs the
// action, waits for its result and, if it fails or is interrupted, throws `FunctionRunError` (with the error name or the reason).
// Outside React, `functions(client, app)`.
export { useFunction } from '../ui/src/engine/useFunction'
export { functions, runFunctionAndWait, functionErrorName, functionRule, FunctionRunError } from '../sdk'
export type { AvailableFunction, FunctionApi, FunctionButton, FunctionButtonSelection, FunctionRun, FunctionRunInterruption, FunctionRunOptions, FunctionRunState, FunctionRunSummary, FunctionSelection, RunAndWaitOptions } from '../sdk'

// Notices: `notices(client, app)` lists the recent ones, says who can be notified about a record, notifies by hand
// (`noticeRule` gives the rule of a rejection) and follows the notice stream of whoever uses the page (`watch`, `watchNotices`).
export { notices, noticeRule, watchNotices } from '../sdk'
export type { Notice, NoticeHandlers, NoticeRecipient, NoticeRequest, NoticeResult, NoticeStatus, NoticesApi, WatchNoticesOptions } from '../sdk'

// Files and devices: upload in parts with progress, retry and cancellation (`FileUpload`), read by ranges and with object
// URLs that get released (`readFile`, `readFileBlob`, `readFileThumbnail`, `FileUrls`), and read or listen to the device that
// a `bluetooth` or `serial` field declares (`readDevice`, `listenDevice`) or the machine's location (`readDeviceLocation`).
export {
  FileUpload,
  FileUrls,
  cancelUpload,
  closeUpload,
  createUpload,
  deviceOptions,
  deviceRule,
  fileRule,
  getUpload,
  hasDevices,
  keepFiles,
  listenDevice,
  putUploadPart,
  readDevice,
  readDeviceLocation,
  readFile,
  readFileBlob,
  readFileThumbnail,
  uploadEntry,
} from '../sdk'
export type { DeviceEvent, DeviceField, DeviceLocation, DeviceReading, DeviceState, FileEntry, FilePart, FileValue, ReadBlobOptions, ReadFileOptions, Upload, UploadOptions, UploadPhase, UploadProgress, UploadRequest, UploadSource } from '../sdk'

// Records that are not altered (a screen's `keeping`): `usePrintRecords()` gives `print(screen, ids)`, which prints what
// the engine returns (through the app's window if there is one), and `sheet`, which the view renders wherever it wants; `FrozenNotice` says why a record can no longer be edited and
// `Corrections` lists what corrects it and lets you add another correction. `keepingRule(error)` gives the rule of a rejection.
export { usePrintRecords } from '../ui/src/keeping/usePrintRecords'
export type { UsePrintRecords } from '../ui/src/keeping/usePrintRecords'
export { FrozenNotice } from '../ui/src/keeping/FrozenNotice'
export { Corrections } from '../ui/src/keeping/Corrections'
export { keepingRule, KEEPING_RULES } from '../sdk'
export type { KeepingRule, RecordKeeping } from '../sdk'

// Entries from the internet (`app/entries/<name>.json` atoms): `useEntries()` gives `createLink(id, { record })`, which creates
// a link and returns its address, `available`, `links` and `revoke` (`entryRule` gives the rule of a rejection). Outside
// React, `entries(client, app)`.
export { useEntries } from '../ui/src/engine/useEntries'
export { entries, entryRule } from '../sdk'
export type { AvailableEntry, EntriesApi, EntryLink, EntryLinkOptions, EntryLinkState, EntryRejectionReason, EntryRevocationReason } from '../sdk'

// Ready-made pieces with the base's look and measures: `Button` (`kind` `primary`, one per screen, or `danger`), `Chip`
// (a label, one that can be picked or one that can be removed), `Steps` (a task one step at a time), `LongList`
// (thousands of rows that scroll smoothly) and `Empty` (what a screen shows when it has nothing yet). The look is the
// base's: they take no class, style or size. How to use them: `ready-pieces.md` in the guide.
export { Button, Chip, Empty, LongList, Steps } from '../ui/src/pieces'
export type { ButtonProps, ChipProps, EmptyProps, LongListProps, Step, StepsProps } from '../ui/src/pieces'
