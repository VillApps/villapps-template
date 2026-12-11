// The core of the screen sweep, on synthetic views: what passes and what fails.
import { createElement as h, useEffect, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../ui/src/ErrorBoundary'
import { IDLE_RENDER_BUDGET, measureIdle, sweepFailures } from './sweep'

function views() {
  const Row = ({ n }: { n: number }) => h('li', null, `row ${n}`)
  const Rows = () => h('ul', null, [1, 2, 3, 4].map((n) => h(Row, { key: n, n })))
  const Quiet = () => h('main', null, h(Rows), h('button', { className: 'primary' }, 'Save'))
  const Clock = () => {
    const [n, setN] = useState(0)
    useEffect(() => { const id = setInterval(() => setN((v) => v + 1), 1000); return () => clearInterval(id) }, [])
    return h('span', null, n)
  }
  const LeafClock = () => h('main', null, h(Rows), h(Clock))
  const WholeClock = () => {
    const [n, setN] = useState(0)
    useEffect(() => { const id = setInterval(() => setN((v) => v + 1), 1000); return () => clearInterval(id) }, [])
    return h('main', null, h('span', null, n), h(Rows))
  }
  // One component that draws everything: a clock at its top re-renders its 40 rows.
  const OneComponent = () => {
    const [n, setN] = useState(0)
    useEffect(() => { const id = setInterval(() => setN((v) => v + 1), 1000); return () => clearInterval(id) }, [])
    return h('main', { 'data-own-view': '' }, h('span', null, n), h('ul', null, Array.from({ length: 40 }, (_, i) => h('li', { key: i }, `row ${i}`))))
  }
  const FrameLoop = () => {
    const [n, setN] = useState(0)
    useEffect(() => {
      let id = 0
      const tick = () => { setN((v) => v + 1); id = requestAnimationFrame(tick) }
      id = requestAnimationFrame(tick)
      return () => cancelAnimationFrame(id)
    }, [])
    return h('main', { 'data-own-view': '' }, h('span', null, n))
  }
  const Throws = (): never => { throw new Error('boom from the view') }
  const TwoPrimaries = () => h('main', null, h('button', { className: 'primary' }, 'Save'), h('button', { className: 'primary' }, 'Send'))
  const HiddenPrimary = () => h('main', null,
    h('button', { className: 'primary' }, 'Save'),
    h('div', { hidden: true }, h('button', { className: 'primary' }, 'Old')),
    h('div', { style: { display: 'none' } }, h('button', { className: 'primary' }, 'Gone')),
  )
  return { Quiet, LeafClock, WholeClock, OneComponent, FrameLoop, Throws, TwoPrimaries, HiddenPrimary }
}

describe('sweep core', () => {
  it('a quiet view renders nothing while idle and shows its one primary button', async () => {
    const { Quiet } = views()
    const r = await measureIdle(h(Quiet))
    expect(r.idlePerSecond).toEqual([0, 0, 0, 0, 0])
    expect(r.primaries).toEqual(['Save'])
  })

  it('a clock that re-renders only its own leaf stays well under the budget', async () => {
    const { LeafClock } = views()
    const r = await measureIdle(h(LeafClock))
    // The clock component and its span.
    expect(r.idlePerSecond).toEqual([2, 2, 2, 2, 2])
    expect(Math.max(...r.idlePerSecond)).toBeLessThan(IDLE_RENDER_BUDGET)
  })

  it('a clock at the top of the view re-renders the view and its children every second', async () => {
    const { WholeClock } = views()
    const r = await measureIdle(h(WholeClock))
    expect(r.idlePerSecond.every((n) => n > IDLE_RENDER_BUDGET)).toBe(true)
    expect(r.idlePerSecond).toEqual([13, 13, 13, 13, 13])
  })

  it('a clock at the top of a view made of one component goes over the budget', async () => {
    const { OneComponent } = views()
    const r = await measureIdle(h(OneComponent))
    // The component, main, span, ul and 40 li.
    expect(r.idlePerSecond).toEqual([44, 44, 44, 44, 44])
    expect(sweepFailures('one', { ...r, notMounted: null }).length).toBe(1)
  })

  it('a requestAnimationFrame loop is seen', async () => {
    const { FrameLoop } = views()
    const r = await measureIdle(h(FrameLoop))
    expect(Math.min(...r.idlePerSecond)).toBeGreaterThan(IDLE_RENDER_BUDGET)
  })

  it('a view that throws is reported as not mounted, naming the base failure notice', async () => {
    const { Throws } = views()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await measureIdle(h(ErrorBoundary, { name: 'screen app.broken', children: h('div', { 'data-own-view': '' }, h(Throws)) }))
      expect(r.notMounted).toContain('boom from the view')
      expect(sweepFailures('broken', r)[0]).toContain('Screen "broken" did not mount')
    } finally {
      spy.mockRestore()
    }
  })

  it('a view that rendered nothing of its own is reported as not mounted', async () => {
    const r = await measureIdle(h('div', { 'data-own-view': '' }, h('p', { className: 'muted' }, 'Loading')))
    expect(r.notMounted).toContain('never rendered')
    const none = await measureIdle(h('main', null, 'no own view here'))
    expect(none.notMounted).toContain('never rendered')
  })

  it('two visible primary buttons are reported', async () => {
    const { TwoPrimaries } = views()
    const r = await measureIdle(h(TwoPrimaries))
    expect(r.primaries).toEqual(['Save', 'Send'])
  })

  it('a primary button inside a hidden or display-none container does not count', async () => {
    const { HiddenPrimary } = views()
    const r = await measureIdle(h(HiddenPrimary))
    expect(r.primaries).toEqual(['Save'])
  })

  it('the failure messages name the screen for primary buttons and for idle renders', () => {
    const base = { notMounted: null, idlePerSecond: [0, 0, 0, 0, 0], primaries: ['Save'] }
    expect(sweepFailures('plan/overview', base)).toEqual([])
    const buttons = sweepFailures('plan/overview', { ...base, primaries: ['Save', 'Send'] })
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toContain('Screen "plan/overview"')
    expect(buttons[0]).toContain('primary buttons')
    const idle = sweepFailures('plan/overview', { ...base, idlePerSecond: [0, IDLE_RENDER_BUDGET + 1, 0, 0, 0] })
    expect(idle).toHaveLength(1)
    expect(idle[0]).toContain('Screen "plan/overview"')
    expect(idle[0]).toContain('per idle second')
  })
})
