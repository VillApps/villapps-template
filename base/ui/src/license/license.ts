import type { EngineError, ErrorDetail, LicenseStatus } from '../../../sdk'

/**
 * The license rules this page can receive, in a rejection or in the state's problems, with their text in the six
 * languages (`license.rule.<rule>`). One that is not here is shown with the engine's message.
 */
export const LICENSE_RULES = [
  'license_outside_plan',
  'license_read_only',
  'license_no_seat',
  'license_altered',
  'license_other_system',
  'license_other_business',
  'license_other_engine',
  'license_stale',
  'license_clock_wrong',
  'license_moved',
  'license_unregistered_version',
  'license_server_no_key',
] as const

/** The rules by which an offered new version fails (`LicenseOffer.rule`), with their text in `license.offer.rule.<rule>`. */
export const OFFER_RULES = [
  'offer_unreachable',
  'offer_address_not_allowed',
  'offer_too_large',
  'offer_altered',
  'offer_other_system',
  'offer_other_manifest',
  'offer_engine_failed',
] as const

const OFFER_TRANSLATED: ReadonlySet<string> = new Set(OFFER_RULES)

/** The key of the text saying why an offer failed, or `null` if it is shown with the engine's message. */
export function offerRuleKey(rule: string | null): string | null {
  return rule && OFFER_TRANSLATED.has(rule) ? `license.offer.rule.${rule}` : null
}

const TRANSLATED: ReadonlySet<string> = new Set(LICENSE_RULES)
/** The engine uses these two also outside licenses: their own text only applies to license problems. */
const SERVER_PROBLEMS: ReadonlySet<string> = new Set(['service_unreachable', 'service_rejected'])

/** The key of the text of a license rule, or `null` if it is shown with the engine's message. */
export function licenseRuleKey(rule: string): string | null {
  return TRANSLATED.has(rule) ? `license.rule.${rule}` : null
}

export function licenseProblemKey(rule: string): string | null {
  return SERVER_PROBLEMS.has(rule) ? `license.rule.${rule}` : licenseRuleKey(rule)
}

/** Was what was denied denied by the license (and not by a permission of the person)? */
export function isLicenseDenial(error: EngineError): boolean {
  return error.code === 'permission_denied' && error.details.some((d: ErrorDetail) => licenseRuleKey(d.rule) !== null)
}

export type LicenseBlock = 'not_activated' | 'expired' | 'no_seat'

/** Why the license does not let the person using the page write; `null` if it does, or if the app is free. */
export function licenseBlock(license: LicenseStatus | null | undefined): LicenseBlock | null {
  if (!license) return null
  if (license.state === 'not_activated' || license.state === 'expired') return license.state
  return license.own_seat === 'without' ? 'no_seat' : null
}

/** The reason the license ends (or ended), as a text key. */
export function licenseWhyKey(license: LicenseStatus): string {
  if (license.cause === 'offline') return 'license.why.offline'
  switch (license.reason) {
    case 'payment_failed':
    case 'suspended':
    case 'cancelled':
    case 'trial':
    case 'courtesy':
      return `license.why.${license.reason}`
    default:
      return 'license.why.unpaid'
  }
}

/**
 * The problems that are told to whoever uses the page. The unregistered version is the owner's business; nobody cares
 * that the license server does not answer as long as the license is still valid.
 */
export function visibleProblems(license: LicenseStatus, isOwner: boolean): LicenseStatus['problems'] {
  return license.problems.filter((p) => {
    if (p.rule === 'license_unregistered_version') return isOwner
    if (SERVER_PROBLEMS.has(p.rule) || p.rule === 'license_server_no_key') return license.state !== 'active'
    return true
  })
}

/** The address where to pay, only if it is `https` (the license server sets it; nothing else is opened). */
export function payAddress(license: LicenseStatus): string | null {
  if (!license.pay_url) return null
  try {
    return new URL(license.pay_url).protocol === 'https:' ? license.pay_url : null
  } catch {
    return null
  }
}

/** The same address rule for the one to stop paying the own subscription: only `https`. */
export function seatAddress(license: LicenseStatus): string | null {
  if (!license.seat_url) return null
  try {
    return new URL(license.seat_url).protocol === 'https:' ? license.seat_url : null
  } catch {
    return null
  }
}

/** Whoever administers receives the notice of the new version; the others, nothing. Just after it is applied, the state may still carry it for a moment. */
export function offerFor(license: LicenseStatus, administers: boolean): NonNullable<LicenseStatus['offer']> | null {
  return administers && license.offer && license.offer.version !== license.system_version ? license.offer : null
}

/**
 * The seat notices that were already closed, per app (the address with which they were closed). It lives in memory: the
 * base does not use browser storage (`base/schemas/atoms.test.ts` forbids it, because of the engine session), so the
 * notice comes back when the page is reloaded.
 */
const dismissedSeatNotices = new Map<string, string>()

/** Was the seat notice with this address already closed on this page? */
export function seatNoticeDismissed(appId: string, address: string): boolean {
  return dismissedSeatNotices.get(appId) === address
}

/** Remembers that the notice of that app with that address was closed (another address shows it again). */
export function dismissSeatNotice(appId: string, address: string): void {
  dismissedSeatNotices.set(appId, address)
}
