// The times with which the page recovers from a cut by itself.

/** The longest each read of the app is waited for before cutting it and asking again: doubles with each one cut, from `min` to `max`. */
export const LOAD_TIMEOUT_MS = { min: 15_000, max: 60_000 }
/** Wait between attempts to read the app: grows from `min` to `max`. */
export const LOAD_RETRY_MS = { min: 1_000, max: 15_000 }
/** Wait between attempts of a query that failed for something transient: grows from `min` to `max`. */
export const QUERY_RETRY_MS = { min: 1_000, max: 30_000 }
/** A query the engine cuts for taking too long is retried this many times: if it is too heavy, repeating it only adds load. */
export const QUERY_TIMEOUT_RETRIES = 3
/** On coming back to the page, a stream silent for longer than these heartbeats is taken as lost. */
export const SILENT_AFTER_HEARTBEATS = 1.5
/** How long after a reload the page may not reload itself again because of a missing piece. */
export const STALE_RELOAD_GUARD_MS = 5 * 60_000
