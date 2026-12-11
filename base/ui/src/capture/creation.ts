import { EngineError, hasRule, newUuid, PIECES_CAPABILITY, type EngineClient, type EngineInfo, type EngineRecord, type SaveOptions, type WriteValues } from '../../../sdk'

/** The creation was already done in an earlier attempt, but whoever did it can no longer read that record (it was deleted, or a rule does not let them see it). */
export class SavedUnreadable extends EngineError {
  constructor(
    readonly record: number,
    cause: EngineError,
  ) {
    super(cause.status, cause.code, cause.message, cause.details)
  }
}

/**
 * A form's creation: all its attempts carry the same `Idempotency-Key`, so saving again when the response was lost
 * does not create another record. If the engine answers that it already created it, that is the record; whatever the
 * user changed since then is applied to it.
 */
export class Creation {
  private readonly key = newUuid()
  /** What was sent in the attempts of which it is not known whether they created something. */
  private unanswered: WriteValues[] = []

  constructor(
    private client: EngineClient,
    private app: string,
    private screen: string,
  ) {}

  /** `cleared(field)`: what a field that was sent and is no longer sent is emptied with. */
  async save(info: EngineInfo | null, values: WriteValues, cleared: (field: string) => WriteValues[string], options: SaveOptions = {}): Promise<EngineRecord> {
    const { client, app, screen } = this
    // The header goes through the page's gate since the engine serves the screen pieces.
    const keyed = info !== null && info.capabilities.includes('creations') && info.capabilities.includes(PIECES_CAPABILITY)
    try {
      return (await client.createRecord(app, screen, values, keyed ? { ...options, key: this.key } : options)).record
    } catch (error) {
      const id = hasRule(error, 'already_created') ? error.details.find((d) => d.rule === 'already_created')!.record : undefined
      if (id === undefined || id === null) {
        if (!(error instanceof EngineError) || error.status === 0 || error.status >= 500 || error.code === 'unexpected_response') this.unanswered.push(values)
        throw error
      }
      const unreadable = (e: unknown): never => {
        throw e instanceof EngineError && (e.status === 404 || e.status === 403) ? new SavedUnreadable(id, e) : e
      }
      const { record } = await client.getRecord(app, screen, id).catch(unreadable)
      const changed: WriteValues = {}
      for (const field of new Set([values, ...this.unanswered].flatMap(Object.keys))) {
        if (this.unanswered.some((sent) => JSON.stringify(sent[field]) !== JSON.stringify(values[field]))) changed[field] = field in values ? values[field]! : cleared(field)
      }
      if (Object.keys(changed).length === 0) return record
      return (await client.updateRecord(app, screen, id, changed, record.updated_at)).record
    }
  }
}
