// Keeps the template's copy of the engine contract (v1) equal to a contract folder.
//
// The template ships the contract whole, split by who reads each part:
//   *.yaml                                  -> base/sdk/
//   schemas/ of what an app declares        -> base/schemas/        (APP_SCHEMAS below)
//   every other schemas/*.schema.json       -> base/sdk/schemas/
//   schemas/blueprint/*.json                -> base/sdk/schemas/blueprint/   (the entities of the project's blueprint)
//   README.md, mcp-tools.json, ai-operations.json, conformance/, examples/, fixtures/ -> base/contract/
// Nothing else is copied: a file of the contract folder that fits none of these stops the run, so that nothing
// reaches the copy, and nothing is left out of it, without someone deciding. NEVER_COPIED says what stays out on
// purpose, and so does the folder fixtures/blueprint (see OUT_FOLDERS). When the folder is in a git checkout only the files git tracks there are read: a file that is merely lying
// in the folder is not part of the contract.
//
// Use:  node base/sdk/scripts/sync-contract.mjs <contract/v1 folder>           copies, and removes what the folder no longer has
//       node base/sdk/scripts/sync-contract.mjs --check <contract/v1 folder>   changes nothing; exits 1 and lists every difference
// After copying, run `npm run generate:sdk`, `npm run guide` and `npm run manifest`.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from '../../bin/entry.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const templateRoot = resolve(here, '..', '..', '..')

/** The schemas an app's files are written against: they live in base/schemas, where the guide and every `$schema` point. */
export const APP_SCHEMAS = [
  'ai-step', 'app', 'common', 'entry', 'field-type', 'function', 'invitation', 'limits', 'load', 'manifest', 'menu', 'query',
  'row-rule', 'screen', 'source', 'tool',
].map((name) => `${name}.schema.json`)

/** The SHA-256 of a file name, in hex: how NEVER_COPIED knows a file without spelling its name. */
export const nameHash = (name) => createHash('sha256').update(name).digest('hex')

/**
 * The files of the contract folder that are never part of the copy, each known by the SHA-256 of its name, wherever in
 * the folder it is: working notes of the engine's repository that are not part of the contract. Nothing else is left
 * out: any other file this script cannot place stops the run.
 */
export const NEVER_COPIED = ['fd18c0ad9b71412cd5d658a6dc3f2e54eef799b6a230a046b22077bf1d2d45cd']

/**
 * Folders of the contract that never reach the copy: fixtures/blueprint holds about 13 MB of equivalence vectors of the
 * engine's blueprint and the generator that makes them. Only the engine checks itself against them; an app does not
 * read them, so they would only weigh down every clone of the template.
 */
export const OUT_FOLDERS = ['fixtures/blueprint']

/** The folders of the contract that go to base/contract as they are. */
const WHOLE_FOLDERS = ['conformance', 'examples', 'fixtures']
/** The top-level files that go to base/contract. */
const TOP_FILES = ['README.md', 'mcp-tools.json', 'ai-operations.json']

/** Files the operating system leaves behind; they are not part of anything. */
const junk = (name) => name === '.DS_Store' || name.startsWith('._')

/** Every file under `dir`, as paths relative to it with `/`, sorted. */
export function filesUnder(dir) {
  if (!existsSync(dir)) return []
  const out = []
  const walk = (rel) => {
    for (const name of readdirSync(join(dir, rel)).sort()) {
      if (junk(name)) continue
      const next = rel ? `${rel}/${name}` : name
      if (statSync(join(dir, next)).isDirectory()) walk(next)
      else out.push(next)
    }
  }
  walk('')
  return out
}

/**
 * Where a file of the contract folder goes in the template (from the template root), or null if it is never copied
 * (`never`: the name hashes of what stays out).
 */
export function destinationOf(file, never = NEVER_COPIED) {
  const parts = file.split('/')
  if (OUT_FOLDERS.some((folder) => file.startsWith(`${folder}/`))) return null
  if (never.includes(nameHash(parts[parts.length - 1]))) return null
  if (parts.length === 1) {
    if (file.endsWith('.yaml')) return `base/sdk/${file}`
    if (TOP_FILES.includes(file)) return `base/contract/${file}`
  } else if (parts[0] === 'schemas' && parts.length === 2 && file.endsWith('.schema.json')) {
    return APP_SCHEMAS.includes(parts[1]) ? `base/schemas/${parts[1]}` : `base/sdk/schemas/${parts[1]}`
  } else if (parts[0] === 'schemas' && parts[1] === 'blueprint' && parts.length === 3 && file.endsWith('.json')) {
    return `base/sdk/schemas/blueprint/${parts[2]}`
  } else if (WHOLE_FOLDERS.includes(parts[0])) {
    return `base/contract/${file}`
  }
  throw new Error(`${file}: the contract folder has a file this script does not know where to put (see destinationOf).`)
}

/**
 * The files git tracks under `dir` (relative to it, sorted) that are on disk, or null when `dir` is not in a git
 * checkout or git is not there.
 */
export function trackedFiles(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
    return out.split('\0').filter((file) => file && !junk(file.split('/').pop()) && existsSync(join(dir, file))).sort()
  } catch {
    return null
  }
}

/**
 * The files of a contract folder: the ones git tracks when it is in a checkout, else every file in it. A folder inside
 * a checkout in which git tracks nothing is an error, never an empty contract: copying from it would delete the copy.
 */
export function contractFiles(contractDir) {
  const tracked = trackedFiles(contractDir)
  if (tracked && tracked.length === 0) {
    throw new Error(`${contractDir}: git tracks no file in this folder, though it is inside a git checkout. Add its files to git, or copy from a folder that is not in a checkout.`)
  }
  return tracked ?? filesUnder(contractDir)
}

/** The files lying in a contract folder that git does not track there (none outside a checkout): they are not read. */
export function untrackedFiles(contractDir) {
  const tracked = trackedFiles(contractDir)
  if (!tracked) return []
  const known = new Set(tracked)
  return filesUnder(contractDir).filter((file) => !known.has(file))
}

/** The copy a contract folder asks for: `[{ from, to }]`, `from` relative to the folder and `to` to the template root. */
export function plan(contractDir, never = NEVER_COPIED) {
  if (!existsSync(join(contractDir, 'openapi.yaml'))) throw new Error(`${contractDir}: not a contract folder (it has no openapi.yaml).`)
  const out = []
  for (const from of contractFiles(contractDir)) {
    const to = destinationOf(from, never)
    if (to) out.push({ from, to })
  }
  return out
}

/** The files the template holds today as its copy of the contract, relative to the template root, sorted. */
export function copyFiles(root = templateRoot) {
  const out = []
  for (const f of filesUnder(join(root, 'base', 'sdk'))) if (!f.includes('/') && f.endsWith('.yaml')) out.push(`base/sdk/${f}`)
  for (const f of filesUnder(join(root, 'base', 'schemas'))) if (!f.includes('/') && f.endsWith('.schema.json')) out.push(`base/schemas/${f}`)
  for (const f of filesUnder(join(root, 'base', 'sdk', 'schemas'))) out.push(`base/sdk/schemas/${f}`)
  for (const f of filesUnder(join(root, 'base', 'contract'))) out.push(`base/contract/${f}`)
  return out.sort()
}

/**
 * How the template's copy differs from a contract folder: one line per difference, empty when they are equal byte
 * for byte and the copy holds nothing else.
 */
export function differences(contractDir, root = templateRoot, never = NEVER_COPIED) {
  const out = []
  const wanted = new Set()
  for (const { from, to } of plan(contractDir, never)) {
    wanted.add(to)
    if (!existsSync(join(root, to))) out.push(`missing: ${to} (the contract has ${from})`)
    else if (!readFileSync(join(contractDir, from)).equals(readFileSync(join(root, to)))) out.push(`differs: ${to} (from ${from})`)
  }
  for (const file of copyFiles(root)) if (!wanted.has(file)) out.push(`not in the contract: ${file}`)
  return out
}

/** Makes the template's copy equal to the contract folder. Returns `{ written, removed }`, as lists of paths. */
export function sync(contractDir, root = templateRoot, never = NEVER_COPIED) {
  const written = []
  const wanted = new Set()
  for (const { from, to } of plan(contractDir, never)) {
    wanted.add(to)
    const bytes = readFileSync(join(contractDir, from))
    const target = join(root, to)
    if (existsSync(target) && readFileSync(target).equals(bytes)) continue
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
    written.push(to)
  }
  const removed = copyFiles(root).filter((file) => !wanted.has(file))
  for (const file of removed) rmSync(join(root, file))
  return { written, removed }
}

function main(argv) {
  const check = argv[0] === '--check'
  const folder = check ? argv[1] : argv[0]
  if (!folder || argv.length !== (check ? 2 : 1)) {
    console.error('use: node base/sdk/scripts/sync-contract.mjs [--check] <contract/v1 folder>')
    return 2
  }
  const contractDir = resolve(folder)
  for (const file of untrackedFiles(contractDir)) console.log(`left out (git does not track it in the contract folder): ${file}`)
  if (check) {
    const found = differences(contractDir)
    for (const line of found) console.log(line)
    console.log(found.length ? `${found.length} differences with ${contractDir}` : 'The copy of the contract equals the folder.')
    return found.length ? 1 : 0
  }
  const { written, removed } = sync(contractDir)
  for (const file of written) console.log(`written: ${file}`)
  for (const file of removed) console.log(`removed: ${file}`)
  console.log(`${written.length} written, ${removed.length} removed. Now run: npm run generate:sdk, npm run guide and npm run manifest.`)
  return 0
}

if (isMain(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 2
  }
}
