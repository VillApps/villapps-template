/**
 * The two base controls the engine's "test the app" may press, by this attribute and nothing else: the one that opens
 * the first record of a base list and the one that opens the form of a new record. Neither saves anything: opening a
 * record only reads it, and the new form is not saved until the person saves it. The attribute does not rename the
 * control. The AI window reports it only outside the app's own code (`[data-own-view]`), so app code cannot pose as the
 * base; only one control of each is marked, and a second one on the page makes the engine skip both.
 */
export const BASE_MARK = 'data-villapps-base'
export const FIRST_RECORD_MARK = 'first-record'
export const NEW_RECORD_MARK = 'new-record'
