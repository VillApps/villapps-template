import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { SESSION_EVENT, type WindowSession } from '../../sdk'
import { applyTheme, followTheme } from './theme'

const session = (theme?: 'light' | 'dark'): WindowSession => ({ door: 'http://127.0.0.1:1', token: 't', app: 'a', ...(theme ? { theme } : {}) })
const renew = (s: WindowSession) => window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: s }))
const attr = () => document.documentElement.getAttribute('data-theme')

afterEach(() => document.documentElement.removeAttribute('data-theme'))

describe('theme of the window', () => {
  it('with a theme in the session it sets data-theme at start', () => {
    const stop = followTheme(session('dark'))
    expect(attr()).toBe('dark')
    stop()
  })

  it('without a theme it leaves no attribute (it follows the system)', () => {
    document.documentElement.dataset.theme = 'dark'
    applyTheme(session())
    expect(attr()).toBeNull()
    applyTheme(null)
    expect(attr()).toBeNull()
  })

  it('forced dark takes the brand\'s dark variant and forced light, the light one', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'styles.css'), 'utf8')
    const dark = css.match(/:root\[data-theme='dark'\]\s*\{([^}]*)\}/)![1]!
    expect(dark).toContain('--accent: var(--brand-accent-dark')
    expect(dark).toContain('--accent-line: var(--brand-line-dark')
    expect(dark).toContain('--focus: var(--brand-line-dark')
    expect(css.match(/:root \{([^}]*)\}/)![1]).toContain('--accent: var(--brand-accent-light')
    // unforced, a dark system also uses the dark variant, unless light was forced
    expect(css).toMatch(/prefers-color-scheme: dark\)[\s\S]*:root:not\(\[data-theme='light'\]\)/)
  })
})

describe('theme change on the fly', () => {
  it('a renewed session changes the attribute without reloading and, without a theme, removes it', () => {
    const marker = document.createElement('input')
    marker.value = 'escrito'
    document.body.append(marker)
    const stop = followTheme(session('light'))
    expect(attr()).toBe('light')
    renew(session('dark'))
    expect(attr()).toBe('dark')
    renew(session())
    expect(attr()).toBeNull()
    expect(document.body.contains(marker)).toBe(true)
    expect(marker.value).toBe('escrito')
    stop()
    renew(session('light'))
    expect(attr()).toBeNull()
    marker.remove()
  })

  it('ignores a session of another app', () => {
    const stop = followTheme(session('dark'))
    renew({ ...session('light'), app: 'otra' })
    expect(attr()).toBe('dark')
    stop()
  })
})
