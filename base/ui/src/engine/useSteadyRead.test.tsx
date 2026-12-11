import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_WAIT_MS, useSteadyRead } from './useSteadyRead'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('useSteadyRead', () => {
  it('with nonstop changes it keeps reading, at most once per interval, and every read is applied', async () => {
    let applied = 0
    const read = vi.fn((alive: () => boolean) => new Promise<void>((resolve) => setTimeout(resolve, 300)).then(() => void (alive() && (applied += 1))))
    const { rerender } = renderHook(({ version }) => useSteadyRead(read, version, 250), { initialProps: { version: 0 } })
    // A notice every 50 ms for 3 s: before, each one restarted the wait and discarded the read in flight.
    for (let i = 1; i <= 60; i += 1) {
      rerender({ version: i })
      await pass(50)
    }
    expect(applied).toBeGreaterThanOrEqual(8)
    expect(read.mock.calls.length).toBeLessThanOrEqual(11)
  })

  it('a read that does not answer does not stop the following ones, and whatever it brings later no longer counts', async () => {
    const applied: number[] = []
    const answers: Array<() => void> = []
    const read = vi.fn((alive: () => boolean) => {
      const n = read.mock.calls.length
      return new Promise<void>((resolve) => answers.push(resolve)).then(() => void (alive() && applied.push(n)))
    })
    const { rerender } = renderHook(({ version }) => useSteadyRead(read, version, 250), { initialProps: { version: 0 } })
    rerender({ version: 1 })
    await pass(READ_WAIT_MS - 1)
    expect(read).toHaveBeenCalledTimes(1)
    await pass(5)
    expect(read).toHaveBeenCalledTimes(2)
    answers[1]!()
    await pass(0)
    answers[0]!()
    await pass(0)
    expect(applied).toEqual([2])
    rerender({ version: 2 })
    await pass(250)
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('a burst asks for just one more read, and what arrives after unmounting is no longer applied', async () => {
    const alive: Array<() => boolean> = []
    const read = vi.fn(async (is: () => boolean) => void alive.push(is))
    const { rerender, unmount } = renderHook(({ version }) => useSteadyRead(read, version, 250), { initialProps: { version: 0 } })
    await pass(0)
    for (let i = 1; i <= 20; i += 1) rerender({ version: i })
    await pass(1000)
    expect(read).toHaveBeenCalledTimes(2)
    unmount()
    expect(alive.map((is) => is())).toEqual([false, false])
  })
})
