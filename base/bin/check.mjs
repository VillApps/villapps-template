// `npm run check`: the atoms and the base with `villapps-engine check`, the app's text files (`app/messages` and
// `app/field-types/*/messages.json`, which the engine does not read) and the TypeScript types with `tsc`. It fails if any
// of them fails. The files of `base/` that someone touched (the engine compares them with `base/manifest.json`) come
// out apart, as notices: touching the base does not make anything fail.
// With `--types-only` it checks only the types (and says so). With `--example` it checks the example of the base. In a
// bare copy of the template (without `app/app.json`) it says there is no app to check, offers the example and checks only the types.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from './entry.mjs'
import { bareCopyMessage, resolveTarget } from './app-dir.mjs'
import { ENGINE_IS_SERVICE_RULE, engineIsService, engineNotFound, engineRoute, findEngine, say } from './engine.mjs'
import { describeMessageProblem, longTextFindings, parseMessageFile } from './messages.mjs'
import { cssMeasureFindings, describeMeasureFinding, viewMeasureFindings } from './measures.mjs'
import { collectTextEntries, describeLongText } from './long-texts.mjs'
import { findGenerated, reportLines, syncFunctions } from './functions-build.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const templateRoot = resolve(here, '..', '..')

/** Is it a notice about a file of the base (and not a problem of an atom)? Its file (`base/…`) or its rule (`base_…`) says so. */
export function isBaseNotice(diagnostic) {
  return String(diagnostic?.file ?? '').startsWith('base/') || String(diagnostic?.rule ?? '').startsWith('base_')
}

/** The engine's `--json` output, or `null` if it is not that (an old or fake engine): then it is shown as is. */
export function parseEngineReport(text) {
  try {
    const report = JSON.parse(text ?? '')
    return report && typeof report === 'object' && Array.isArray(report.diagnostics) ? report : null
  } catch {
    return null
  }
}

/** Did the engine check in its own process because the machine has the service and its channel does not open (`engine_is_service`)? */
export function engineSaysService(report) {
  return Array.isArray(report.skipped) && report.skipped.some((s) => s?.reason === ENGINE_IS_SERVICE_RULE)
}

/** Splits the engine's output: the problems of the atoms on one side and the notices of the base on the other. */
export function splitReport(report) {
  const base = [...(Array.isArray(report.base) ? report.base : []), ...report.diagnostics.filter(isBaseNotice)]
  return { atoms: report.diagnostics.filter((d) => !isBaseNotice(d)), base }
}

// The app's text files (`messages/<language>.json` and `field-types/<type>/messages.json` under `appDir`) that cannot be read, each with its problem.
export function messageFileProblems(appDir) {
  const files = []
  const messages = join(appDir, 'messages')
  if (existsSync(messages)) for (const name of readdirSync(messages).sort()) if (name.endsWith('.json')) files.push({ path: join(messages, name), shape: 'flat' })
  const fieldTypes = join(appDir, 'field-types')
  if (existsSync(fieldTypes)) {
    for (const name of readdirSync(fieldTypes).sort()) {
      const path = join(fieldTypes, name, 'messages.json')
      if (existsSync(path)) files.push({ path, shape: 'by-language' })
    }
  }
  const problems = []
  for (const { path, shape } of files) {
    const parsed = parseMessageFile(readFileSync(path, 'utf8'), shape)
    if (parsed.problem) problems.push({ path, problem: parsed.problem })
  }
  return problems
}

/** The app's stylesheets and views (the `.css` and `.tsx` files under `app/`, without tests and installed packages), sorted. */
export function styledFiles(appDir) {
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.name.endsWith('.css') || (/\.tsx?$/.test(entry.name) && !/\.(test\.tsx?|d\.ts)$/.test(entry.name))) out.push(path)
    }
  }
  if (existsSync(appDir)) walk(appDir)
  return out
}

/** The loose measures of the app (`base/bin/measures.mjs`), with each file named from the app's folder. */
export function measureFindings(folder, appDir) {
  return styledFiles(appDir).flatMap((path) => {
    const file = relative(folder, path).split('\\').join('/')
    const text = readFileSync(path, 'utf8')
    return path.endsWith('.css') ? cssMeasureFindings(text, file) : viewMeasureFindings(text, file)
  })
}

/** One line per diagnostic, like the engine's: `app  error  file  field  [rule]  message`. */
function diagnosticLine(app, d, env) {
  const severity = d.severity === 'error' ? 'error' : say('aviso', 'warning', env)
  const last = d.using_last_valid ? say(' (sigue la última versión válida)', ' (the last valid version keeps running)', env) : ''
  return `${app}\t${severity}\t${d.file || '-'}\t${d.field || '-'}\t[${d.rule}]\t${d.message}${last}`
}

function printReport(report, env) {
  const app = report.app ?? '-'
  const { atoms, base } = splitReport(report)
  const errors = atoms.filter((d) => d.severity === 'error').length
  for (const d of atoms) console.log(diagnosticLine(app, d, env))
  if (atoms.length === 0) console.log(say(`${app}: sin problemas.`, `${app}: no problems.`, env))
  else console.log(say(`${app}: ${errors} errores, ${atoms.length - errors} avisos.`, `${app}: ${errors} errors, ${atoms.length - errors} warnings.`, env))
  if (Array.isArray(report.skipped) && report.skipped.length > 0) {
    console.log(say('No pude comprobar, porque dependen de la base de datos:', 'Could not check, because they need the database:', env))
    for (const s of report.skipped) console.log(`  - ${s.what ?? s.check}`)
  }
  if (base.length > 0) {
    console.log(say(`Base (${base.length} avisos; no son fallos, la app sigue):`, `Base (${base.length} notices; they are not failures, the app keeps running):`, env))
    for (const d of base) console.log(`  ${d.file || 'base/'}\t${d.message ?? d.rule ?? ''}`)
  }
}

/** `options.root` is the folder with the app to check (by default, this one); the types are always those of this template.
 * `options.route` replaces the probes of one engine per machine (`engineRoute`: `unit`, `channelOpen`, `state`), to
 * test without depending on whether this machine has the service installed. `options.sync` replaces `syncFunctions`
 * (the join of the actions with `index.js`), to test without esbuild. */
export async function main(argv = process.argv.slice(2), env = process.env, options = {}) {
  const root = options.root ?? templateRoot
  const typesOnly = argv.includes('--types-only')
  const target = resolveTarget({ root, example: argv.includes('--example') })
  let failed = false
  let atomsChecked = true

  if (!typesOnly && target.kind !== 'none') {
    // Joining the actions needs no engine: it runs first, and also when the engine is missing or blocked. A `main.js` that is
    // stale or cannot be joined must not pass the check.
    const sync = options.sync ?? syncFunctions
    try {
      const report = await sync(target.folder, target.appDir, { write: true })
      if (findGenerated(target.appDir).length > 0) {
        console.log(say('Acciones con librerías (index.js)…', 'Actions with libraries (index.js)…', env))
        for (const line of reportLines(report, env)) console.log(line)
      }
      if (report.failed.length > 0) failed = true
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      failed = true
    }
  }

  if (!typesOnly && target.kind === 'none') {
    atomsChecked = false
    console.log(bareCopyMessage(say, env))
    console.log(say('Solo tipos: los átomos y la base NO se revisaron.', 'Types only: atoms and base were NOT checked.', env))
  } else if (typesOnly) {
    atomsChecked = false
    console.log(say('Solo tipos: los átomos y la base NO se revisaron.', 'Types only: atoms and base were NOT checked.', env))
  } else {
    const engine = findEngine({ env })
    // `--test-mode` only skips this guard: `villapps-engine check` has no such mode (it never starts an engine; it only reads).
    const route = engineRoute({ env, testMode: argv.includes('--test-mode'), ...options.route })
    if (route.route === 'blocked') {
      // One engine per machine: with the service installed and its channel closed from this account, the engine is not called.
      console.error(`${engineIsService(env, route)} [${ENGINE_IS_SERVICE_RULE}]`)
      console.error(say('Átomos y base sin revisar.', 'Atoms and base not checked.', env))
      failed = true
    } else if (!engine.path) {
      console.error(engineNotFound(engine, env))
      console.error(say('Átomos y base sin revisar.', 'Atoms and base not checked.', env))
      failed = true
    } else {
      console.log(say('Átomos y base (villapps-engine check)…', 'Atoms and base (villapps-engine check)…', env))
      const result = spawnSync(engine.path, ['check', target.folder, '--json'], { stdio: ['inherit', 'pipe', 'inherit'], env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      if (result.error) {
        console.error(result.error.message)
        failed = true
      } else {
        const report = parseEngineReport(result.stdout)
        if (report && engineSaysService(report)) {
          // Windows: `engineRoute` cannot tell whether the service's pipe opens and lets it through; the engine already said
          // `engine_is_service` and checked the folder in its own process, not with the service's engine. It is blocked as on Mac and Linux.
          console.error(say('Átomos y base sin revisar.', 'Atoms and base not checked.', env))
          failed = true
        } else if (report) printReport(report, env)
        else if (result.stdout) console.log(result.stdout.replace(/\n$/, ''))
        if (result.status !== 0) failed = true
      }
    }
  }

  if (!typesOnly && target.kind !== 'none') {
    // The engine does not read the texts and `tsc` does not look at the JSON loaded by folder: here we say which file is wrong.
    const bad = messageFileProblems(target.appDir)
    if (bad.length > 0) {
      failed = true
      console.log(say('Archivos de textos con problemas (la página los salta y lo avisa):', 'Text files with problems (the page skips them and says so):', env))
      for (const { path, problem } of bad) console.log(`  ${relative(target.folder, path).split('\\').join('/')}\t${describeMessageProblem(problem, say('es', 'en', env))}`)
    }
  }

  if (!typesOnly && target.kind !== 'none') {
    // The measures of the app come from the base's names (`var(--space-3)`…): a loose one fails, with the name it should use.
    const loose = measureFindings(target.folder, target.appDir)
    if (loose.length > 0) {
      failed = true
      console.log(say(`Medidas sueltas (${loose.length}): usa los nombres de la base (guía: buenas prácticas).`, `Loose measures (${loose.length}): use the base's names (guide: good practices).`, env))
      for (const finding of loose) console.log(`  ${describeMeasureFinding(finding, say('es', 'en', env))}`)
    }
    // Long texts are a notice: they never fail the check.
    const long = longTextFindings(collectTextEntries(target.appDir))
    if (long.length > 0) {
      console.log(say(`Textos largos (${long.length} avisos; no son fallos):`, `Long texts (${long.length} notices; they are not failures):`, env))
      for (const finding of long) console.log(`  ${describeLongText(finding, say('es', 'en', env))}`)
    }
  }

  console.log(say('Tipos de TypeScript (tsc)…', 'TypeScript types (tsc)…', env))
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
  const types = spawnSync(process.execPath, [tsc, '--noEmit', '-p', resolve(templateRoot, 'tsconfig.json')], { stdio: 'inherit', cwd: templateRoot, env })
  if (types.status !== 0) failed = true

  if (failed) console.log(say('La revisión encontró problemas.', 'The check found problems.', env))
  else if (!atomsChecked) console.log(say('Los tipos están en orden; los átomos no se revisaron.', 'The types are fine; atoms were not checked.', env))
  else console.log(say('Todo en orden.', 'All good.', env))
  return failed ? 1 : 0
}

if (isMain(import.meta.url)) process.exit(await main())
