// The map background of a `location` field (contract v1, `map.yaml`): which provider serves it and whether this person
// accepted it. The owner chooses it on an engine screen; the page only reads it and stores the acceptance.
import type { components } from './schema'

type S = components['schemas']

/** The capability the engine announces in `GET /v1` when it serves the map background. */
export const MAP_CAPABILITY = 'map'

/** The background in force for the caller; `style_url` is requested only if `accepted`. */
export type MapBackground = S['Map']
export type MapProvider = S['MapProvider']
