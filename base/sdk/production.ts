import type { components } from './schema'

type S = components['schemas']

// Production (app-state.yaml): the app runs from a frozen snapshot. The page reads the mode; closing the works,
// going back to works and confirming what the AI asked for belong to the person, on the engine's `production`
// screen (`openPanel`).

/** `works` (in works: the engine follows the app folder) or `production` (the app runs from its snapshot). */
export type AppMode = S['AppMode']
/** The mode, the snapshot, the files that differ from it and the request to go back to works awaiting the person. */
export type Production = S['Production']
export type ProductionDifference = S['ProductionDifference']
export type WorksRequest = S['WorksRequest']
