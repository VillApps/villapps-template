import type { AuditEntry } from '../../../sdk'
import type { Translate } from '../i18n/I18n'

type AuditActor = AuditEntry['actor']

/**
 * Who wrote, in words: the owner person, a guest by name, or the AI with the name it declared (or with that of its
 * registered client). It accepts the actor of the log and that of a record ("owner", "ai", "ai:<name>",
 * "person:<account>", of which it only carries the account, or "entry:<entry>", an entry from the internet).
 */
export function actorLabel(actor: string | (Pick<AuditActor, 'group'> & Partial<AuditActor>), t: Translate): string {
  if (typeof actor === 'string') {
    const i = actor.indexOf(':')
    const kind = i < 0 ? actor : actor.slice(0, i)
    const rest = i < 0 ? undefined : actor.slice(i + 1)
    if (kind === 'ai') return rest ? t('activity.who.ai_named', { name: rest }) : t('activity.who.ai')
    if (kind === 'entry') return t('activity.who.entry', { entry: rest ?? '' })
    if (kind === 'person') return t('activity.who.guest_account', { account: rest ?? '' })
    return t('activity.who.owner')
  }
  // What arrived through an entry from the internet was not written by any person of the app: it says through which
  // entry.
  if (actor.via === 'entry') return t('activity.who.entry', { entry: actor.entry ?? '' })
  if (actor.group === 'ai') {
    const name = actor.client?.name ?? actor.name
    if (!name) return t('activity.who.ai')
    return actor.client && !actor.client.registered ? t('activity.who.ai_declared', { name }) : t('activity.who.ai_named', { name })
  }
  if (actor.person) return actor.person.name
  if (actor.group === 'owner') return t('activity.who.owner')
  return t('activity.who.guest')
}

/**
 * The second "who" line: a guest's group and the door they came in through; nothing if it is the person or the AI on
 * this machine. The `network` door is the local network or the internet (the write does not say which), so it says
 * "from another device", never "over the local network".
 */
export function actorDetail(actor: Pick<AuditActor, 'group'> & Partial<AuditActor>, t: Translate): string | null {
  // An entry is neither a group of the app nor another device: the route already says it.
  if (actor.via === 'entry') return null
  const parts: string[] = []
  if (actor.group !== 'owner' && actor.group !== 'ai') parts.push(t('activity.group', { group: actor.group }))
  if (actor.door === 'network') parts.push(t('activity.door.network'))
  return parts.length > 0 ? parts.join(' · ') : null
}
