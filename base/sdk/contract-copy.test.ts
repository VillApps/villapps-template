// @vitest-environment node
// The template's copy of the engine contract: it is whole, it never carries what stays out of it, its conformance
// runner works from this repository, and `sync-contract.mjs` notices any difference with a contract folder.
//
// Comparing with the engine's own contract folder needs that folder, which a clone of this repository does not have:
// that one test runs only when VILLAPPS_CONTRACT_DIR names it, and says so when it is skipped. A recorded hash was
// not used instead: base/manifest.json already holds the hash of every file of the copy, and no hash kept here can
// tell that the contract has moved on.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { APP_SCHEMAS, NEVER_COPIED, contractFiles, copyFiles, destinationOf, differences, nameHash, plan, sync, untrackedFiles } from './scripts/sync-contract.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const contract = join(root, 'base', 'contract')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-contract-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

function write(dir: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
}

/** What the small contract folder below keeps out of its copy, the way the real list does: by the hash of the name. */
const never = [nameHash('private-notes.json')]

/** A small contract folder with one file of each kind. */
function fakeContract(name: string) {
  const dir = join(tmp, name)
  write(dir, {
    'openapi.yaml': 'openapi: 3.1.0\n',
    'people.yaml': 'paths: {}\n',
    'README.md': '# contract\n',
    'mcp-tools.json': '{}\n',
    'private-notes.json': '{"never": "copied"}\n',
    'schemas/app.schema.json': '{"title": "app"}\n',
    'schemas/villa.schema.json': '{"title": "villa"}\n',
    'conformance/case.schema.json': '{}\n',
    'conformance/run.mjs': '// runner\n',
    'conformance/cases/a.json': '{"id": "a"}\n',
    'examples/app/valid/x.json': '{}\n',
    'fixtures/license/vector.json': '{}\n',
  })
  return dir
}

describe('sync-contract', () => {
  it('puts each part of the contract in its place and never copies what stays out', () => {
    expect(destinationOf('openapi.yaml')).toBe('base/sdk/openapi.yaml')
    expect(destinationOf('schemas/screen.schema.json')).toBe('base/schemas/screen.schema.json')
    expect(destinationOf('schemas/villa.schema.json')).toBe('base/sdk/schemas/villa.schema.json')
    expect(destinationOf('README.md')).toBe('base/contract/README.md')
    expect(destinationOf('conformance/cases/a.json')).toBe('base/contract/conformance/cases/a.json')
    expect(destinationOf('fixtures/license/vector.json')).toBe('base/contract/fixtures/license/vector.json')
    // What stays out is known by the hash of its name, wherever it is; nothing else is ever dropped in silence.
    expect(destinationOf('private-notes.json', never)).toBeNull()
    expect(destinationOf('examples/app/private-notes.json', never)).toBeNull()
    expect(() => destinationOf('private-notes.json')).toThrow(/does not know where to put/)
    expect(() => destinationOf('private-notes-2.json', never)).toThrow(/does not know where to put/)
    expect(NEVER_COPIED.every((hash) => /^[0-9a-f]{64}$/.test(hash))).toBe(true)
    // The blueprint: its schemas go to the sdk; its engine-only vectors stay out on purpose.
    expect(destinationOf('schemas/blueprint/root.json')).toBe('base/sdk/schemas/blueprint/root.json')
    expect(destinationOf('fixtures/blueprint/batch.json')).toBeNull()
    expect(destinationOf('fixtures/blueprint/gen/batch.mts')).toBeNull()
    expect(() => destinationOf('schemas/blueprint/deep/x.json')).toThrow(/does not know where to put/)
    expect(() => destinationOf('notes.txt')).toThrow(/does not know where to put/)
    expect(() => destinationOf('schemas/deep/x.schema.json')).toThrow(/does not know where to put/)
  })

  it('a copy made from a folder has no difference with it, and does not hold the file that stays out', () => {
    const source = fakeContract('source-1')
    const target = join(tmp, 'template-1')
    const { written, removed } = sync(source, target, never)
    expect(removed).toEqual([])
    expect(written).toHaveLength(plan(source, never).length)
    expect(differences(source, target, never)).toEqual([])
    expect(copyFiles(target).some((file) => file.includes('private-notes'))).toBe(false)
    expect(existsSync(join(target, 'base/sdk/schemas/villa.schema.json'))).toBe(true)
    // Again: nothing to write.
    expect(sync(source, target, never)).toEqual({ written: [], removed: [] })
  })

  it('says every difference: a changed file, a missing one and one the contract no longer has', () => {
    const source = fakeContract('source-2')
    const target = join(tmp, 'template-2')
    sync(source, target, never)
    writeFileSync(join(target, 'base/sdk/people.yaml'), 'paths: { changed: true }\n')
    rmSync(join(target, 'base/contract/mcp-tools.json'))
    write(target, { 'base/contract/conformance/cases/old.json': '{}\n', 'base/sdk/old.yaml': 'x: 1\n' })
    expect(differences(source, target, never).sort()).toEqual([
      'differs: base/sdk/people.yaml (from people.yaml)',
      'missing: base/contract/mcp-tools.json (the contract has mcp-tools.json)',
      'not in the contract: base/contract/conformance/cases/old.json',
      'not in the contract: base/sdk/old.yaml',
    ])
    // Copying again repairs all of it, and what is not a copy of the contract is left alone.
    write(target, { 'base/sdk/client.ts': 'export {}\n', 'base/schemas/atoms.test.ts': 'export {}\n' })
    const { written, removed } = sync(source, target, never)
    expect(written.sort()).toEqual(['base/contract/mcp-tools.json', 'base/sdk/people.yaml'])
    expect(removed.sort()).toEqual(['base/contract/conformance/cases/old.json', 'base/sdk/old.yaml'])
    expect(differences(source, target, never)).toEqual([])
    expect(existsSync(join(target, 'base/sdk/client.ts'))).toBe(true)
    expect(existsSync(join(target, 'base/schemas/atoms.test.ts'))).toBe(true)
  })

  it('in a git checkout reads only the files git tracks in the folder', () => {
    const repo = join(tmp, 'checkout')
    const source = join(repo, 'contract')
    write(source, { 'openapi.yaml': 'openapi: 3.1.0\n', 'people.yaml': 'paths: {}\n', 'schemas/app.schema.json': '{}\n' })
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore' })
    git('init', '-q')
    git('add', '.')
    // Lying in the folder, never added: a file nobody decided on, and one this script could not even place.
    write(source, { 'sources.yaml': 'paths: {}\n', 'notes.txt': 'not part of the contract\n' })
    expect(contractFiles(source)).toEqual(['openapi.yaml', 'people.yaml', 'schemas/app.schema.json'])
    expect(untrackedFiles(source)).toEqual(['notes.txt', 'sources.yaml'])
    const target = join(tmp, 'template-checkout')
    expect(sync(source, target).written.sort()).toEqual(['base/schemas/app.schema.json', 'base/sdk/openapi.yaml', 'base/sdk/people.yaml'])
    expect(differences(source, target)).toEqual([])
    // Once git tracks them they count: one is copied, the other stops the run.
    git('add', 'contract/sources.yaml')
    expect(differences(source, target)).toEqual(['missing: base/sdk/sources.yaml (the contract has sources.yaml)'])
    git('add', 'contract/notes.txt')
    expect(() => plan(source)).toThrow(/notes\.txt: the contract folder has a file this script does not know where to put/)
    // Outside a checkout every file of the folder is read.
    expect(untrackedFiles(fakeContract('source-plain'))).toEqual([])
  })

  it('stops at a contract folder inside a checkout that does not track it, and leaves the copy alone', () => {
    const repo = join(tmp, 'checkout-untracked')
    const source = join(repo, 'contract')
    write(repo, { 'README.md': '# other things\n' })
    write(source, { 'openapi.yaml': 'openapi: 3.1.0\n', 'people.yaml': 'paths: {}\n' })
    execFileSync('git', ['-C', repo, 'init', '-q'], { stdio: 'ignore' })
    execFileSync('git', ['-C', repo, 'add', 'README.md'], { stdio: 'ignore' })
    // A copy made before, from the same files outside any checkout.
    const plain = join(tmp, 'source-untracked-plain')
    write(plain, { 'openapi.yaml': 'openapi: 3.1.0\n', 'people.yaml': 'paths: {}\n' })
    const target = join(tmp, 'template-untracked')
    sync(plain, target)
    expect(() => contractFiles(source)).toThrow(/git tracks no file in this folder/)
    expect(() => plan(source)).toThrow(/git tracks no file in this folder/)
    expect(() => differences(source, target)).toThrow(/git tracks no file in this folder/)
    expect(() => sync(source, target)).toThrow(/git tracks no file in this folder/)
    expect(copyFiles(target)).toEqual(['base/sdk/openapi.yaml', 'base/sdk/people.yaml'])
  })

  it('refuses a folder that is not a contract', () => {
    const empty = join(tmp, 'empty')
    mkdirSync(empty)
    expect(() => plan(empty)).toThrow(/not a contract folder/)
  })
})

describe('the copy of the contract in this repository', () => {
  const files = copyFiles(root)

  it('is whole: the API files, every schema, the MCP tools, the cases, their runner and the README', () => {
    for (const file of ['base/sdk/openapi.yaml', 'base/contract/README.md', 'base/contract/mcp-tools.json', 'base/contract/conformance/case.schema.json', 'base/contract/conformance/run.mjs', 'base/contract/conformance/lib.mjs', 'base/contract/fixtures/license/vector.json']) {
      expect(files, file).toContain(file)
    }
    for (const schema of APP_SCHEMAS) expect(files, schema).toContain(`base/schemas/${schema}`)
    expect(files.filter((file) => file.startsWith('base/contract/conformance/cases/')).length).toBeGreaterThan(0)
    // Every file of the contract that another one references is here.
    const openapi = readFileSync(join(root, 'base/sdk/openapi.yaml'), 'utf8')
    for (const [, yaml] of openapi.matchAll(/\$ref: '\.\/([a-z-]+\.yaml)#/g)) expect(files, yaml).toContain(`base/sdk/${yaml}`)
    for (const file of files.filter((f) => f.startsWith('base/sdk/') && f.endsWith('.yaml'))) {
      for (const [, schema] of readFileSync(join(root, file), 'utf8').matchAll(/\$ref: '\.\/schemas\/([a-z-]+\.schema\.json)/g)) {
        expect(files.includes(`base/schemas/${schema}`) || files.includes(`base/sdk/schemas/${schema}`), `${file}: ${schema}`).toBe(true)
      }
    }
  })

  it('neither carries nor names the file that stays out of it', () => {
    expect(files.filter((file) => NEVER_COPIED.includes(nameHash(file.split('/').pop()!)))).toEqual([])
    // Naming it: any file name written inside a file of the copy whose hash is in the list.
    for (const file of files) {
      const names = readFileSync(join(root, file), 'utf8').match(/[A-Za-z0-9][A-Za-z0-9._-]*\.[a-z]{2,5}\b/g) ?? []
      expect([...new Set(names)].filter((name) => NEVER_COPIED.includes(nameHash(name))), `${file} names a file that stays out`).toEqual([])
    }
  })

  it('declares version 1.0 and its README says so', () => {
    const version = /^  version: (\S+)$/m.exec(readFileSync(join(root, 'base/sdk/openapi.yaml'), 'utf8'))?.[1]
    expect(version).toBe('1.0.0')
    const readme = readFileSync(join(contract, 'README.md'), 'utf8')
    expect(readme).toContain('`info.version` is `1.0.0`')
    expect(readme).not.toMatch(/\bdraft\b(?! 2020)/i)
  })

  it('its runner reads every case from here and names the ones a delivered engine skips', () => {
    // No engine is started: --dry-run checks each case and says which ones would run with the given capabilities.
    const cases = files.filter((file) => file.startsWith('base/contract/conformance/cases/')).map((file) => JSON.parse(readFileSync(join(root, file), 'utf8')) as { id: string; requires?: string[] })
    const delivered = [...new Set(cases.flatMap((c) => c.requires ?? []))].filter((capability) => capability !== 'test-license')
    const out = execFileSync(process.execPath, [join(contract, 'conformance', 'run.mjs'), '--dry-run', '--capabilities', delivered.join(',')], { encoding: 'utf8' })
    const skipped = cases.filter((c) => (c.requires ?? []).includes('test-license')).map((c) => c.id).sort()
    expect(skipped.length).toBeGreaterThan(0)
    expect(skipped.every((id) => id.startsWith('license.'))).toBe(true)
    expect(out).toContain(`${cases.length} cases read: ${cases.length - skipped.length} would run, ${skipped.length} would be skipped, 0 with problems`)
    expect(out).toContain('Skipped (did not run; the engine does not announce what the case requires):')
    for (const id of skipped) expect(out).toContain(`  ${id} (test-license)`)
  })

  const given = process.env.VILLAPPS_CONTRACT_DIR
  it.skipIf(!given)(`equals the contract folder of VILLAPPS_CONTRACT_DIR${given ? '' : ' (skipped: set VILLAPPS_CONTRACT_DIR to an engine contract/v1 folder to compare)'}`, () => {
    expect(differences(given!, root)).toEqual([])
  })
})
