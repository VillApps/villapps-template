import type { EngineClient } from './client'
import type { components } from './schema'

type S = components['schemas']

/** A form entry for which the caller can create links (`AvailableEntry`): its screen, its fields and its limits. */
export type AvailableEntry = S['AvailableEntry']
/** A link (`EntryLink`): its state, how much was written, what was rejected and, while it works, its address (`url`). */
export type EntryLink = S['EntryLink']
/** `pending` (not yet registered with the account server), `live`, `used`, `expired` or `revoked`. */
export type EntryLinkState = S['EntryLinkState']
/** Why the engine itself revoked a link: the entry changed, whoever created it lost the permission or the account changed. */
export type EntryRevocationReason = S['EntryRevocationReason']
/** Why something sent through a link was not written (`unknown_field`, `invalid_value`, `bad_signature`…). */
export type EntryRejectionReason = S['EntryRejectionReason']
/** The record that the link changes (required if the entry is `writes: update`) and, if less than declared is wanted, `expires_in` (`24h`, `7d`) and `uses`. */
export type EntryLinkOptions = S['CreateEntryLinkRequest']

/**
 * Entries from the internet (atoms `app/entries/<name>.json`) bound to an app. Creating a link belongs to the person
 * who uses the page (never to the AI) and requires the entry's permission and being able to make that same write; a rejection is
 * the engine's `EngineError` (see `entryRule`).
 */
export interface EntriesApi {
  /** The form entries for which the caller can create links; empty if this engine cannot open them. */
  available(): Promise<AvailableEntry[]>
  /** Creates a link and returns its address (`url`), to hand it to whoever will fill in the form. */
  createLink(entry: string, options?: EntryLinkOptions): Promise<EntryLink>
  /**
   * The links of an entry (or only those of one record), newest first. On the page everyone, the owner too, sees
   * only the ones they created there; the engine's «Entries» screen shows them all. If the engine revoked it, `revoked_reason` says why.
   */
  links(entry: string, record?: number): Promise<EntryLink[]>
  /** Revokes a link of one's own, expired ones too: nothing more is written through it. Returns the link as it ended up. */
  revoke(link: string): Promise<EntryLink>
}

export function entries(client: EngineClient, app: string): EntriesApi {
  return {
    available: () => client.listAvailableEntries(app),
    createLink: (entry, options) => client.createEntryLink(app, entry, options),
    links: (entry, record) => client.listEntryLinks(app, entry, record),
    revoke: (link) => client.revokeEntryLink(app, link),
  }
}

/** The rule with which the engine rejected a link (`entries_need_server`, `account_required`, `entry_record_required`, `entry_row_rule`, `denied`…), or `null`. */
export { functionRule as entryRule } from './functions'
