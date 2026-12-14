import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { hasOwnApp } from './app-dir.mjs'
import { diffManifest, sha256Of, writeManifest } from './manifest.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const tmp = mkdtempSync(join(tmpdir(), 'villapps-update-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

function git(cwd: string, ...args: string[]): string {
  try {
    return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    throw new Error(`git ${args.join(' ')}: ${(error as { stderr?: string }).stderr ?? error}`)
  }
}

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function hashTree(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) Object.assign(out, hashTree(path, `${prefix}${entry.name}/`))
    else out[`${prefix}${entry.name}`] = sha256Of(readFileSync(path))
  }
  return out
}

/** What git tracks (or would track) in this folder, without `app/` (except its package.json): the template as an app receives it. */
function templateFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  const files = out.split('\0').filter((f) => f && existsSync(join(root, f)) && (!f.startsWith('app/') || f === 'app/package.json'))
  // A path that git marks with the `not-in-template` attribute is not part of the template that is published: no app
  // that takes the base from the public repository receives it.
  const attrs = execFileSync('git', ['check-attr', '-z', '--stdin', 'not-in-template'], { cwd: root, encoding: 'utf8', input: files.map((f) => `${f}\0`).join('') }).split('\0')
  const left = new Set(files.filter((_, i) => attrs[i * 3 + 2] === 'set'))
  return files.filter((f) => !left.has(f))
}

describe('updating the base under an app', () => {
  // Only in the template: an app made from it may have more things of its own outside app/ (notes, other folders).
  it.skipIf(hasOwnApp(root))('outside base/ the template only brings the root files and app/package.json: nothing else an app could change and conflict on', () => {
    const allowed = new Set(['AGENTS.md', 'README.md', 'LICENSE', 'NOTICE', '.gitignore', '.gitattributes', 'package.json', 'package-lock.json', 'tsconfig.json', 'vitest.config.ts', 'app/package.json'])
    const outside = templateFiles().filter((f) => !f.startsWith('base/'))
    expect(outside.filter((f) => !allowed.has(f))).toEqual([])
    // The guide and the README of the base live inside base/; the root ones belong to the base too (they change with an update): the app describes itself in app/README.md.
    expect(existsSync(join(root, 'base', 'README.md'))).toBe(true)
    expect(existsSync(join(root, 'base', 'guide', 'README.md'))).toBe(true)
    // AGENTS.md is read in every conversation: it stays short, now in bytes because it carries the request-to-page map (one line per row).
    expect(Buffer.byteLength(readFileSync(join(root, 'AGENTS.md'), 'utf8'))).toBeLessThanOrEqual(8192)
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toContain('app/AGENTS.md')
  })

  it('bringing a new base into a clone with the `base` remote does not touch app/, does not conflict with what the app changed and leaves the manifest up to date', () => {
    // The base repository and an app cloned from it, with the `base` remote.
    const baseRepo = join(tmp, 'base-repo')
    mkdirSync(baseRepo)
    git(baseRepo, 'init', '-q', '-b', 'main')
    for (const f of templateFiles()) {
      mkdirSync(dirname(join(baseRepo, f)), { recursive: true })
      cpSync(join(root, f), join(baseRepo, f))
    }
    writeManifest(baseRepo)
    git(baseRepo, 'add', '-A')
    git(baseRepo, 'commit', '-q', '-m', 'base 1')
    const appRepo = join(tmp, 'app-repo')
    git(tmp, 'clone', '-q', '--no-local', baseRepo, appRepo)
    git(appRepo, 'remote', 'rename', 'origin', 'base')

    // The app works only inside app/: its files, a library in app/package.json, and its description and its notes (app/README.md, app/AGENTS.md).
    write(join(appRepo, 'app', 'app.json'), '{"kind":"app","id":"mine"}\n')
    write(join(appRepo, 'app', 'screens', 'chart', 'View.tsx'), 'export default function V() { return null }\n')
    write(join(appRepo, 'app', 'AGENTS.md'), 'Notas de esta app.\n')
    write(join(appRepo, 'app', 'README.md'), 'Mi app: para qué sirve.\n')
    const appPkg = JSON.parse(readFileSync(join(appRepo, 'app', 'package.json'), 'utf8'))
    appPkg.dependencies['some-lib'] = '1.2.3'
    writeFileSync(join(appRepo, 'app', 'package.json'), `${JSON.stringify(appPkg, null, 2)}\n`)
    git(appRepo, 'add', '-A')
    git(appRepo, 'commit', '-q', '-m', 'app: lo mío')
    const appBefore = hashTree(join(appRepo, 'app'))

    // The base releases a new version: it changes and adds files of base/ and of the root (README, AGENTS), bumps the version and regenerates its manifest.
    writeFileSync(join(baseRepo, 'base', 'bin', 'engine.mjs'), `${readFileSync(join(baseRepo, 'base', 'bin', 'engine.mjs'), 'utf8')}// base 2\n`)
    write(join(baseRepo, 'base', 'guide', 'nueva.md'), 'Una página nueva de la guía.\n')
    for (const file of ['README.md', 'AGENTS.md']) writeFileSync(join(baseRepo, file), `${readFileSync(join(baseRepo, file), 'utf8')}\nCambio de la base 2.\n`)
    for (const file of [join(baseRepo, 'base', 'package.json'), join(baseRepo, 'package.json')]) {
      writeFileSync(file, readFileSync(file, 'utf8').replace(/"version": "[^"]+"/, '"version": "9.9.9"'))
    }
    writeManifest(baseRepo)
    git(baseRepo, 'add', '-A')
    git(baseRepo, 'commit', '-q', '-m', 'base 2')

    git(appRepo, 'pull', '--no-rebase', '--no-edit', 'base', 'main')
    expect(git(appRepo, 'status', '--porcelain').trim()).toBe('')
    // The app's own folder did not change (with its README and its notes); the base's is the new one; the root files are the base's.
    expect(hashTree(join(appRepo, 'app'))).toEqual(appBefore)
    expect(hashTree(join(appRepo, 'base'))).toEqual(hashTree(join(baseRepo, 'base')))
    expect(readFileSync(join(appRepo, 'app', 'README.md'), 'utf8')).toBe('Mi app: para qué sirve.\n')
    for (const file of ['README.md', 'AGENTS.md']) expect(readFileSync(join(appRepo, file), 'utf8')).toBe(readFileSync(join(baseRepo, file), 'utf8'))
    expect(JSON.parse(readFileSync(join(appRepo, 'package.json'), 'utf8')).version).toBe('9.9.9')
    // With the new base the manifest matches the files, and touching a file of the base is noticed and says which one.
    expect(diffManifest(appRepo).upToDate).toBe(true)
    writeFileSync(join(appRepo, 'base', 'bin', 'check.mjs'), '// tocado\n')
    expect(diffManifest(appRepo).modified).toEqual(['bin/check.mjs'])
  }, 60_000)

  it('if the person edited the root README.md and the base also changes it, the guide resolves it with the base version without losing the text: it is first moved to app/README.md', () => {
    const baseRepo = join(tmp, 'base-repo-readme')
    mkdirSync(baseRepo)
    git(baseRepo, 'init', '-q', '-b', 'main')
    for (const f of templateFiles()) {
      mkdirSync(dirname(join(baseRepo, f)), { recursive: true })
      cpSync(join(root, f), join(baseRepo, f))
    }
    git(baseRepo, 'add', '-A')
    git(baseRepo, 'commit', '-q', '-m', 'base 1')
    const appRepo = join(tmp, 'app-repo-readme')
    git(tmp, 'clone', '-q', '--no-local', baseRepo, appRepo)
    git(appRepo, 'remote', 'rename', 'origin', 'base')

    // The person (or their AI) described the app in the root README, as they should not have.
    writeFileSync(join(appRepo, 'README.md'), 'Mi app: para qué sirve.\n')
    git(appRepo, 'add', '-A')
    git(appRepo, 'commit', '-q', '-m', 'app: README en la raíz')
    writeFileSync(join(baseRepo, 'README.md'), `${readFileSync(join(baseRepo, 'README.md'), 'utf8')}\nCambio de la base 2.\n`)
    git(baseRepo, 'add', '-A')
    git(baseRepo, 'commit', '-q', '-m', 'base 2')

    // The conflict happens and the guide rules: save the text in app/ (`git show HEAD:README.md`), then `--theirs`, `add` and `commit`.
    expect(() => git(appRepo, 'pull', '--no-rebase', '--no-edit', 'base', 'main')).toThrow()
    expect(git(appRepo, 'status', '--porcelain')).toContain('UU README.md')
    const mine = git(appRepo, 'show', 'HEAD:README.md')
    expect(mine).toBe('Mi app: para qué sirve.\n')
    write(join(appRepo, 'app', 'README.md'), mine)
    git(appRepo, 'checkout', '--theirs', 'README.md')
    git(appRepo, 'add', 'README.md', 'app/README.md')
    git(appRepo, 'commit', '-q', '--no-edit')
    expect(git(appRepo, 'status', '--porcelain').trim()).toBe('')
    expect(readFileSync(join(appRepo, 'README.md'), 'utf8')).toBe(readFileSync(join(baseRepo, 'README.md'), 'utf8'))
    expect(readFileSync(join(appRepo, 'app', 'README.md'), 'utf8')).toBe('Mi app: para qué sirve.\n')
  }, 60_000)

  it.skipIf(hasOwnApp(root))('a bare copy of the template brings only its package.json in app/, which is where the app installs its libraries', () => {
    expect(readdirSync(join(root, 'app'))).toEqual(['package.json'])
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    expect(pkg.workspaces).toEqual(['base', 'app'])
    // The own libraries go in app/package.json; the root only brings the tools of the base and none of any app.
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([])
  })
})
