// Types of contract v1, taken from schema.d.ts (generated from the engine's openapi.yaml).
import type { components } from './schema'
import type { DetailOf, ListPieces, Near, ScreenPieces } from './pieces'

type S = components['schemas']

export type ErrorCode = S['ErrorCode']
export type ErrorDetail = S['ErrorDetail']
export type EngineInfo = S['EngineInfo']
export type AppInfo = S['App']
export type AtomEntry = S['AtomEntry']
export type Diagnostic = S['Diagnostic']
export type PendingChange = S['PendingChange']
export type AppStatus = S['AppStatus']
/** The license of a system (`GET …/status`, key `license`); it is not present in a free app. */
export type LicenseStatus = S['LicenseStatus']
export type EngineRecord = S['Record']
export type RecordEnvelope = S['RecordEnvelope']
export type RecordPage = S['RecordPage']
export type ReadValue = S['ReadValue']
export type RelationValue = S['RelationValue']
export type WriteValues = S['WriteValues']
export type BatchOperation = S['BatchOperation']
export type AuditEntry = S['AuditEntry']
export type ChangeEvent = S['ChangeEvent']
export type ResyncEvent = S['ResyncEvent']
export type HeartbeatEvent = S['HeartbeatEvent']
export type AtomRef = S['AtomEntry']['ref']
/** An external source (`source` atom) with its state, without key or fingerprint. */
export type Source = S['Source']
export type PanelName = 'grants' | 'pending-changes' | 'record' | 'account' | 'people' | 'sharing' | 'loads' | 'sources' | 'production' | 'undo' | 'brand' | 'map' | 'blueprint' | 'messages'

// People: who the caller is, the groups, the people, sharing and the published page.
export type Me = S['Me']
export type PersonRef = S['PersonRef']
export type ClientRef = S['ClientRef']
export type Group = S['Group']
export type Person = S['Person']
export type SharingState = S['SharingState']
export type NetworkSessionInfo = S['NetworkSessionInfo']
export type PageState = S['PageState']
/** A permission group: `owner`, `ai` and `admins` are the reserved ones; the others are created by the person or an administrator. */
export type GroupId = S['group']

/**
 * What the page can ask of each engine screen (`POST …/panels/{panel}/open`). It only asks: it does not read the
 * screen or operate it. What does not belong to the screen is `400 bad_request` (rule `panel_arguments`).
 */
export interface PanelArguments {
  /** The permissions; `focus` preselects an atom. */
  grants: { focus?: AtomRef }
  /** The changes awaiting confirmation; `focus` preselects one by its id. */
  'pending-changes': { focus?: number }
  /** The full record; `screen` is required and `record` is absent to create a new one there. */
  record: { screen: string; record?: number }
  /** The account (create it, sign in, contacts). No arguments. */
  account: Record<string, never>
  /** The people and groups of this app; `focus` names a group or a person's account. */
  people: { focus?: string }
  /** Sharing this app (turn on, page, sessions). No arguments. */
  sharing: Record<string, never>
  /** Closing the works, going back to works and what the AI requested. No arguments. */
  production: Record<string, never>
  /** The AI calls, their plans and what it asked to undo; `focus` names a call (`AuditEntry.call`). */
  undo: { focus?: string }
  /** The owner's brand (name, colour and logo). No arguments. */
  brand: Record<string, never>
  /** The map background (provider, key and off switch): owner settings. No arguments. */
  map: Record<string, never>
  /** The loads of this app (confirm a run, try them and adjust them). No arguments. */
  loads: Record<string, never>
  /** The external sources of this app (connect them, test them, disconnect them). No arguments. */
  sources: Record<string, never>
  /** The project's blueprint, «Tu proyecto»: the map and the owner's corrections. No arguments. */
  blueprint: Record<string, never>
  /** The Messages screen of the engine, shown inside the app's window. No arguments; the page learns only `{opened}`. */
  messages: Record<string, never>
}
export type QueryParams = S['QueryParams']
export type ResultColumn = S['ResultColumn']
export type QueryResult = S['QueryResult']

/** A query requested in a read: its atom id and its parameters by name. */
export interface ReadQuery {
  id: string
  params?: QueryParams
}

/** A query answered within a single-snapshot read. */
export type ReadQueryResult = QueryResult & { id: string }

/** The response of `POST …/read`: one result per query, in the requested order, and the fingerprint of the whole. */
export interface ReadSnapshot {
  etag: string
  results: ReadQueryResult[]
}

/** A file of a file field, as read in a record (`files.yaml`). */
export type FileValue = S['FileValue']
/** A file of a file field, as written: a completed upload (`upload`) or one the record already has (`file`). */
export type FileEntry = S['FileEntry']

/** A value sent to the engine: text, number, boolean, empty, a list of ids (multi_relation) or the field's files. */
export type WriteValue = string | number | boolean | null | number[] | FileEntry[]

export interface ListRecordsParams {
  search?: string
  /** Contract filter (`common.schema.json#/$defs/filter`); the client encodes it as JSON. */
  filter?: unknown[]
  /** Column; with a leading `-`, descending. */
  order?: string
  limit?: number
  cursor?: string
  // Screen pieces (capability `screen-pieces`).
  /** Order by proximity to a point; it does not go together with `order`. */
  near?: Near
  /** The detail panel being read: the parent screen, its record and the field that points to it. */
  detail?: DetailOf
  /** The caller's day (YYYY-MM-DD), for what depends on it. */
  today?: string
}

/** A page of the audit log: most recent first and the key of the next one (`null` if there are no more). */
export interface AuditPage {
  entries: AuditEntry[]
  next_cursor: string | null
}

export interface ListAuditParams {
  screen?: string
  record?: number
  /** A group: `owner`, `ai`, `admins` or one created by the person. */
  group?: string
  /** Only what was done by this person (their account). */
  person?: string
  /** Only what was done by this AI client (its name). */
  client?: string
  /** Only this audit log action. */
  action?: AuditEntry['action']
  since?: string
  limit?: number
  cursor?: string
}

/** A string or a map per language, as in the atoms. */
export type LocalizedText = string | Record<string, string>

export type FieldRule = {
  name: string
  aliases?: string[]
  label: LocalizedText
  /** One of the twenty-two base types or the id of a field-type atom (it contains a dot). */
  type: string
  required?: boolean
  min?: number
  max?: number
  pattern?: string
  options?: string[]
  decimals?: number
  default?: string | number | boolean
  relation?: { screen: string; display: string[] }
} & FieldTypeKeys

/** The keys specific to the thirteen types (`screen.schema.json`); each type accepts only its own. */
export interface FieldTypeKeys {
  /** code: the symbologies it accepts. */
  formats?: CodeFormat[]
  /** nfc: the phone offers to lock the tag. */
  lock?: boolean
  /** photo, video, audio, scan. */
  max_mb?: number
  /** video, audio. */
  max_seconds?: number
  /** photo. */
  max_count?: number
  /** bluetooth and serial: read or listen. scan: space or object. */
  mode?: 'read' | 'listen' | 'space' | 'object'
  /** reading: what is measured. */
  measure?: ReadingMeasure
  /** bluetooth. */
  service?: string
  characteristic?: string
  byte_order?: string
  offset?: number
  /** bluetooth and serial. */
  format?: string
  scale?: number
  unit?: string
  device?: string
  /** serial. */
  transport?: string
  vid?: string
  pid?: string
  baud?: number
  bits?: number
  parity?: string
  stop?: number
  end?: string
  request?: string
  prefix?: string
  decimal?: string
}

export type CodeFormat = 'ean13' | 'ean8' | 'upc_a' | 'upc_e' | 'code39' | 'code93' | 'code128' | 'itf14' | 'codabar' | 'qr' | 'datamatrix' | 'pdf417' | 'aztec'
export type ReadingMeasure = 'inclination' | 'heading' | 'altitude' | 'steps' | 'pressure' | 'light' | 'distance'

/** The keys a field takes from its `field-type` atom (besides `pattern`, `min`, `max`, `options` and `decimals`). */
export const FIELD_TYPE_KEYS = [
  'formats', 'lock', 'max_mb', 'max_seconds', 'max_count', 'mode', 'measure', 'service', 'characteristic', 'format', 'byte_order', 'offset',
  'scale', 'unit', 'device', 'transport', 'vid', 'pid', 'baud', 'bits', 'parity', 'stop', 'end', 'request', 'prefix', 'decimal',
] as const satisfies ReadonlyArray<keyof FieldTypeKeys>

export interface ScreenDefinition extends ScreenPieces {
  kind: 'screen'
  id: string
  title: LocalizedText
  description?: LocalizedText
  hidden?: boolean
  view?: 'capture' | 'custom'
  table?: string
  allows?: Array<'create' | 'edit' | 'delete'>
  fields?: FieldRule[]
  list?: {
    columns: string[]
    order?: { column: string; dir?: 'asc' | 'desc' }
    filter?: unknown[]
    search?: string[]
    totals?: string[]
  } & ListPieces
  /** Only in a custom view: the queries covered by this screen's export permission. */
  exports?: string[]
  keeping?: ScreenKeeping
}

/** How the records of a capture screen are kept (`keeping` of `screen.schema.json`). */
export interface ScreenKeeping {
  freeze?: { field: string; values: string[] }
  delete?: 'retire'
  retain?: { days?: number; months?: number; years?: number }
  log?: Array<'read' | 'print'>
}

export interface MenuLeaf {
  label: LocalizedText
  icon?: string
  screen: string
}

export interface MenuEntry {
  label: LocalizedText
  icon?: string
  screen?: string
  items?: MenuLeaf[]
}

export interface MenuDefinition {
  kind: 'menu'
  id: string
  title?: LocalizedText
  entries: MenuEntry[]
  /** The app's home page (only in the app menu, `app.main`). */
  home?: { accesses: Array<{ screen: string; label?: LocalizedText; icon?: string }> }
}

export interface AppDefinition {
  kind: 'app'
  id: string
  title: LocalizedText
  language: string
  api_version: string
  home?: string
  /** How `currency` fields look: the ISO 4217 code (without it, `$`) and 0 or 2 decimals. */
  currency?: AppCurrency
}

export interface AppCurrency {
  code?: string
  decimals?: 0 | 2
}

export interface FieldTypeDefinition extends FieldTypeKeys {
  kind: 'field-type'
  id: string
  title: LocalizedText
  base: BaseFieldType
  pattern?: string
  min?: number
  max?: number
  options?: string[]
  decimals?: number
}

export const BASE_FIELD_TYPES = [
  'text',
  'choice',
  'integer',
  'decimal',
  'date',
  'datetime',
  'boolean',
  'relation',
  'multi_relation',
  // The eight non-file types and the five file types.
  'currency',
  'code',
  'location',
  'reading',
  'nfc',
  'bluetooth',
  'link',
  'serial',
  'file',
  'photo',
  'video',
  'audio',
  'scan',
] as const

export type BaseFieldType = (typeof BASE_FIELD_TYPES)[number]

export function isBaseFieldType(value: string): value is BaseFieldType {
  return (BASE_FIELD_TYPES as readonly string[]).includes(value)
}

/** The five file types: they have no column; they are written and read as a list of files. */
export const FILE_FIELD_TYPES = ['file', 'photo', 'video', 'audio', 'scan'] as const
export type FileFieldType = (typeof FILE_FIELD_TYPES)[number]

export function isFileFieldType(value: string): value is FileFieldType {
  return (FILE_FIELD_TYPES as readonly string[]).includes(value)
}
