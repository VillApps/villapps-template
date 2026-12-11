import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as base from '@villapps/base'
import * as testing from '@villapps/base/testing'
import * as sdk from '../sdk'

const here = dirname(fileURLToPath(import.meta.url))
const exampleApp = resolve(here, '..', 'example', 'app')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(path)
  }
  return out
}

describe('public surface of the base', () => {
  it('the test of a custom view mounts the app with what `@villapps/base/testing` exports', () => {
    expect(Object.keys(testing).sort()).toEqual(['FakeEngine', 'FakeQueryError', 'atomEntry', 'renderApp'])
  })

  it('offers the ready-made pieces (added, never removed)', () => {
    for (const name of ['Button', 'Chip', 'Empty', 'LongList', 'Steps']) expect(typeof (base as Record<string, unknown>)[name]).toBe('function')
  })

  it('every SDK function that the guide teaches to call (`name(`) is imported from `@villapps/base`', () => {
    const guide = resolve(here, '..', 'guide')
    const pages = (dir: string, out: string[] = []): string[] => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) pages(path, out)
        else if (name.endsWith('.md')) out.push(path)
      }
      return out
    }
    const text = pages(guide).map((p) => readFileSync(p, 'utf8')).join('\n')
    const taught = Object.keys(sdk).filter((name) => new RegExp(`\\b${name}\\(`).test(text))
    expect(taught).toContain('notices')
    expect(taught.filter((name) => !(name in base))).toEqual([])
  })

  // The example is the model the guide gives to apps (views and their tests): what it imports, an app can import.
  it('the example (code and tests) only imports from `@villapps/base`, `@villapps/base/testing`, packages and its own files', () => {
    const offenders: string[] = []
    for (const file of walk(exampleApp)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const target = match[1]!
        if (!target.startsWith('.')) continue
        const resolved = resolve(dirname(file), target)
        if (!resolved.startsWith(exampleApp + sep)) offenders.push(`${file.slice(exampleApp.length + 1)} → ${target}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
