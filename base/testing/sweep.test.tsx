// The screen sweep: every custom view of the app under test, mounted against the fake engine with the app's own
// atoms, must mount, show at most one primary button and stay quiet while idle (budget in `sweep.ts`). Nobody writes
// this test: it runs in every `npm test` because it lives in the base. Timers longer than the 5 s idle window are not seen.
import { createElement } from 'react'
import { beforeAll, describe, expect, it } from 'vitest'
import { App } from '../ui/src/App'
import { customViews, engineForApp, preloadViews } from './app-atoms'
import { measureIdle, sweepFailures } from './sweep'

const views = customViews()

describe('screen sweep', () => {
  // Views are lazy: load them before the fake clock so the shell's own import finds them cached.
  beforeAll(preloadViews)

  if (views.length === 0) {
    it.skip('the app has no custom views to sweep', () => {})
  }

  for (const view of views) {
    it(`${view.dir}: mounts, one primary button and quiet while idle`, async () => {
      const fake = engineForApp(view.id)
      const result = await measureIdle(createElement(App, { client: fake.client('en'), appId: fake.appId, preferredLanguages: ['en'] }))
      if (process.env.SWEEP_REPORT) console.log(`SWEEP ${view.dir} idle=${result.idlePerSecond.join(',')} primaries=${result.primaries.length} notMounted=${result.notMounted}`)
      expect(sweepFailures(view.dir, result)).toEqual([])
    })
  }
})
