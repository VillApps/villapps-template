// The only thing the test of a custom view or field type may import from the base to mount the app against a
// fake engine: `import { FakeEngine, renderApp } from '@villapps/base/testing'`. It only exists in tests (vitest
// resolves it; the page bundle does not include it). Like `index.ts`, it is a contract with the apps: things are added, never removed.
export { FakeEngine, FakeQueryError } from '../testing/fake-engine'
export type {
  FakeAiAnswer,
  FakeAiStepDefinition,
  FakeAiStepRun,
  FakeEntryDefinition,
  FakeEntryOutcome,
  FakeFunctionAnswer,
  FakeFunctionAnswerer,
  FakeFunctionButton,
  FakeFunctionDefinition,
  FakeFunctionPlan,
  FakeFunctionRun,
  FakeFunctionSelection,
  FakeLoadAnswer,
  FakeLoadDefinition,
  FakeLoadProblem,
  FakeQuery,
  RecordedRequest,
} from '../testing/fake-engine'
export type { FakeDevice } from '../testing/fake-files-devices'
export { renderApp } from '../testing/render'
export { atomEntry } from '../testing/fixtures'
