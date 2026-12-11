import type { SequenceDeclaration } from '../../../sdk'

// The pure runner of the capture sequences: no React, no network and no clock. A run is the sequence the user
// tapped, with its steps frozen when tapped and what the series carries over from one round to the next.

export type SequenceMode = 'create' | 'update'
export type Phase = 'step' | 'save' | 'form'

export interface Run {
  sequence: SequenceDeclaration
  mode: SequenceMode
  steps: string[]
  /** The sequence's steps when tapped: a round's `steps` lacks those its record denies. */
  all: string[]
  /** Steps whose value feeds «done»: the `code` and `nfc` ones of a create. */
  codes: string[]
  round: number
  saved: number
  /** The `keep` values the round brings (empty in the first). */
  kept: Record<string, unknown>
  /** The codes of the creates already saved in this series. */
  read: string[]
  step: number
  phase: Phase
  /** Steps of this round that captured something. */
  captured: number
  /** Update: this round's record, or `null` while it is not found. */
  recordId: number | null
  /** Update: the records this series already changed. */
  updated: number[]
}

export const keepOf = (run: Pick<Run, 'sequence'>): string[] => run.sequence.keep ?? []

/** The field types this page captures in a step; `reading` and `scan` do not: they are skipped and left for the form. */
const STEP_TYPES = new Set(['code', 'location', 'nfc', 'photo', 'video', 'audio', 'file', 'text'])
export const CODE_TYPES = new Set(['code', 'nfc'])

/** The steps that run here: those the user can see and this page captures. */
export function runnableSteps(sequence: SequenceDeclaration, typeOf: (field: string) => string | undefined, withheld: ReadonlySet<string>): { run: string[]; left: string[] } {
  const run: string[] = []
  const left: string[] = []
  for (const step of sequence.steps) {
    const type = typeOf(step)
    if (type === undefined || withheld.has(step)) continue
    ;(STEP_TYPES.has(type) ? run : left).push(step)
  }
  return { run, left }
}

/** How the round ends: it saves by itself if so declared, except the first with `keep`, which goes through the form. */
export function endOfRound(run: Pick<Run, 'sequence' | 'round'>): Exclude<Phase, 'step'> {
  if (run.sequence.at_end !== 'save') return 'form'
  return keepOf(run).length > 0 && run.round === 1 ? 'form' : 'save'
}

export function startRun(sequence: SequenceDeclaration, mode: SequenceMode, steps: readonly string[], codes: readonly string[]): Run {
  return {
    sequence,
    mode,
    steps: [...steps],
    all: [...steps],
    codes: mode === 'create' ? codes.filter((c) => steps.includes(c)) : [],
    round: 1,
    saved: 0,
    kept: {},
    read: [],
    step: 0,
    phase: 'step',
    captured: 0,
    recordId: null,
    updated: [],
  }
}

export const currentStep = (run: Run): string | null => (run.phase === 'step' ? (run.steps[run.step] ?? null) : null)

/**
 * The current step finished, captured or skipped. A round in which no step captured anything does not save by itself (it would write
 * an empty record and, in a series, another identical round without end): it stays in the form.
 */
export function stepDone(run: Run, result: 'captured' | 'skipped'): Run {
  if (run.phase !== 'step') return run
  const captured = run.captured + (result === 'captured' ? 1 : 0)
  const step = run.step + 1
  if (step < run.steps.length) return { ...run, step, captured }
  const end = endOfRound(run)
  // When updating, what was kept from the first round is already something to write.
  const nothing = captured === 0 && (run.mode === 'create' || Object.keys(run.kept).length === 0)
  return { ...run, step, captured, phase: end === 'save' && nothing ? 'form' : end }
}

/**
 * Update: the first step found the record. If no other step runs here and the sequence keeps nothing,
 * the round ends in the form: there is nothing to write. The steps that record denies (`denied`) leave the round.
 */
export function recordFound(run: Run, id: number, denied: readonly string[] = []): Run {
  if (run.mode !== 'update' || run.phase !== 'step' || run.step !== 0 || run.recordId !== null) return run
  const next: Run = { ...run, recordId: id, step: 1, steps: run.steps.filter((s, i) => i === 0 || !denied.includes(s)) }
  return next.step < run.steps.length ? next : { ...next, phase: keepOf(run).length > 0 ? endOfRound(run) : 'form' }
}

/** Saving by itself failed: the series is paused in the form, losing nothing. */
export const paused = (run: Run): Run => ({ ...run, phase: 'form' })

/**
 * The round was saved with `values`. Returns the counter and the next round, or `null` if it is not in a series. A create
 * keeps the `keep` fields as they were saved; an update copies only those the user touched in the first
 * round (`touched`), and from the second on carries them over as they are.
 */
export function roundSaved(run: Run, values: Readonly<Record<string, unknown>>, touched: readonly string[] = []): { saved: number; next: Run | null } {
  const saved = run.saved + 1
  if (!run.sequence.in_series) return { saved, next: null }
  const present = (key: string) => values[key] !== undefined && values[key] !== null
  let kept: Record<string, unknown> = {}
  if (run.mode === 'update' && run.round > 1) kept = { ...run.kept }
  else for (const key of keepOf(run)) if (present(key) && (run.mode === 'create' || touched.includes(key))) kept[key] = values[key]
  const codes = run.codes.map((key) => values[key]).filter((v): v is string => typeof v === 'string' && v !== '')
  return {
    saved,
    next: {
      ...run,
      steps: [...run.all],
      round: run.round + 1,
      saved,
      kept,
      read: [...run.read, ...codes],
      step: 0,
      phase: 'step',
      captured: 0,
      recordId: null,
      updated: run.recordId !== null ? [...run.updated, run.recordId] : run.updated,
    },
  }
}

export const alreadyRead = (run: Run, code: string): boolean => run.read.includes(code)
export const alreadyUpdated = (run: Run, id: number): boolean => run.updated.includes(id)
