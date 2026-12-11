// It is found by being in its folder, with no index to edit:
// - a chart type is `charts/<type>/Chart.tsx`: those of the base in `base/ui/src/reports/charts/`, your own in
//   `app/charts/` (and they are declared as `type: "app.<type>"`);
// - a report is `screens/<name>/report.ts` next to the `screen.json` of a custom screen.
// `@villapps-app` is the folder of the app that is running (`app/`, or the base example if that is what was started). Each
// piece is loaded separately, only when needed.
export type ModuleLoader = () => Promise<unknown>

export const chartLoaders: Record<string, ModuleLoader> = {
  ...import.meta.glob('./charts/*/Chart.tsx'),
  ...import.meta.glob('@villapps-app/charts/*/Chart.tsx'),
}

export const reportLoaders: Record<string, ModuleLoader> = import.meta.glob('@villapps-app/screens/*/report.ts')
