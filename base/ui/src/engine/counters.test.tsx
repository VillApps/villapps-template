import { act, render, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { useEngine as usePublicEngine } from '../../../public'
import { EngineProvider, useChangeVersion, useEngine } from './EngineContext'

// The change counters live outside the large context: a write notice does not repaint what only reads the
// engine, and `useChangeVersion` repaints only if one of its tables changed.

const renders = { core: 0, notes: 0, tags: 0 }
const seen = { notes: '', write: -1 }

function Core() {
  useEngine()
  renders.core += 1
  return null
}
function Notes() {
  seen.notes = useChangeVersion('notes')
  renders.notes += 1
  return null
}
function Tags() {
  useChangeVersion('tags')
  renders.tags += 1
  return null
}
function Public() {
  seen.write = usePublicEngine().writeVersion
  return null
}

describe('engine · change counters outside the big context', () => {
  it('a write repaints only who reads that table; the public useEngine still sees writeVersion', async () => {
    const fake = new FakeEngine()
    render(
      <EngineProvider client={fake.client('en')} appId={fake.appId}>
        <Core />
        <Notes />
        <Tags />
        <Public />
      </EngineProvider>,
    )
    await waitFor(() => expect(fake.streams.length).toBe(1))
    // The first resync requested by opening the stream has already happened and the atoms read has settled.
    await new Promise((resolve) => setTimeout(resolve, 100))
    const before = { ...renders }
    const notesBefore = seen.notes
    const writeBefore = seen.write
    act(() => fake.notify({ tables: ['notes'] }))
    await waitFor(() => expect(seen.notes).not.toBe(notesBefore))
    expect(seen.write).toBe(writeBefore + 1)
    expect(renders.core).toBe(before.core)
    expect(renders.tags).toBe(before.tags)
    expect(renders.notes).toBe(before.notes + 1)
  })
})
