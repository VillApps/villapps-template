import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Brand } from '../../../sdk'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { VillAppsMark } from './Brand'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="2" height="2"/></svg>'
const LOGO = { type: 'image/svg+xml', bytes: SVG.length, sha256: 'a'.repeat(64) } as const
const brand = (partial: Partial<Brand>): Brand => ({ origin: 'app', company: null, color: null, second_color: null, logo: null, changed_at: null, ...partial })

// jsdom does not make `blob:` addresses: it records which bytes and which type they were given.
const made: Array<{ url: string; blob: Blob }> = []
const revoked: string[] = []
beforeEach(() => {
  made.length = 0
  revoked.length = 0
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      const url = `blob:fake/${made.length + 1}`
      made.push({ url, blob })
      return url
    },
    revokeObjectURL: (url: string) => void revoked.push(url),
  }))
})
afterEach(() => vi.unstubAllGlobals())

const rootColor = (name: string) => document.documentElement.style.getPropertyValue(name)

describe('the VillApps mark', () => {
  it('is the black-sheet logo with its three paths and the name, painted only by classes', () => {
    const { container } = render(<VillAppsMark />)
    const svg = container.querySelector('svg')!
    expect([...svg.querySelectorAll('path')].map((p) => p.getAttribute('class'))).toEqual(['villapps-logo-back', 'villapps-logo-front', 'villapps-logo-letter'])
    expect(svg).toHaveAttribute('viewBox', '0 0 40 40')
    expect(screen.getByText('VillApps')).toBeInTheDocument()
    expect(container.querySelectorAll('[style], [fill], [stroke]')).toHaveLength(0)
    expect(container.querySelector('.villapps-square')).toBeNull()
  })
})

describe('the client brand', () => {
  it('its logo and company show below the VillApps mark, which goes first', async () => {
    const fake = new FakeEngine()
    fake.brand = brand({ company: 'Panadería Lucero', logo: { ...LOGO } })
    fake.brandLogo = new TextEncoder().encode(SVG)
    const { container } = renderApp(fake)
    await waitFor(() => expect(container.querySelector('.client-logo')).toHaveAttribute('src', 'blob:fake/1'))
    // The mark goes first, in the head row it shares with the menu toggle.
    expect([...container.querySelector('.sidebar')!.children].slice(0, 2).map((e) => e.className)).toEqual(['sidebar-head', 'client-brand'])
    expect(container.querySelector('.sidebar-head')!.firstElementChild).toHaveClass('villapps-mark')
    expect(screen.getByText('VillApps')).toBeInTheDocument()
    expect(screen.getByText('Panadería Lucero')).toBeInTheDocument()
  })

  it('the logo is an image with the type the engine stated: an SVG is never put inside the page', async () => {
    const fake = new FakeEngine()
    fake.brand = brand({ logo: { ...LOGO } })
    fake.brandLogo = new TextEncoder().encode(SVG)
    const { container } = renderApp(fake)
    expect(await screen.findByRole('img', { name: 'Company logo' })).toBeInTheDocument()
    expect(made[0]!.blob.type).toBe('image/svg+xml')
    expect(made[0]!.blob.size).toBe(SVG.length)
    expect(container.querySelector('.client-brand svg')).toBeNull()
  })

  it('without a brand only the VillApps one shows and no logo is requested', async () => {
    const fake = new FakeEngine()
    const { container } = renderApp(fake)
    await waitFor(() => expect(fake.requests.some((r) => r.path.endsWith('/brand'))).toBe(true))
    expect(screen.getByText('VillApps')).toBeInTheDocument()
    expect(container.querySelector('.client-brand')).toBeNull()
    expect(fake.requests.some((r) => r.path.endsWith('/brand/logo'))).toBe(false)
    expect(rootColor('--brand-accent-light')).toBe('')
  })

  it('the colors go to both themes, with the text chosen by contrast, and go away with the brand', async () => {
    const fake = new FakeEngine()
    fake.brand = brand({ color: '#ffe066' })
    const { unmount } = renderApp(fake)
    await waitFor(() => expect(rootColor('--brand-accent-light')).toBe('#ffe066'))
    expect(rootColor('--brand-text-light')).toBe('#000000')
    expect(rootColor('--brand-accent-dark')).not.toBe('')
    fake.brand = brand({ origin: 'none' })
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    await waitFor(() => expect(rootColor('--brand-accent-light')).toBe(''))
    unmount()
  })

  it('when the owner sets theirs, it wins and shows alone; the previous logo is released', async () => {
    const fake = new FakeEngine()
    fake.brand = brand({ company: 'From the file', logo: { ...LOGO } })
    fake.brandLogo = new TextEncoder().encode(SVG)
    const { container } = renderApp(fake)
    await screen.findByText('From the file')
    await waitFor(() => expect(made).toHaveLength(1))
    fake.brand = brand({ origin: 'owner', company: 'From the owner', logo: { type: 'image/png', bytes: 3, sha256: 'b'.repeat(64) } })
    fake.brandLogo = new Uint8Array([1, 2, 3])
    act(() => fake.notify({ tables: [], atoms_changed: true }))
    expect(await screen.findByText('From the owner')).toBeInTheDocument()
    expect(screen.queryByText('From the file')).toBeNull()
    expect(container.querySelector('.client-brand')).toHaveAttribute('data-origin', 'owner')
    await waitFor(() => expect(container.querySelector('.client-logo')).toHaveAttribute('src', 'blob:fake/2'))
    expect(made[1]!.blob.type).toBe('image/png')
    expect(revoked).toEqual(['blob:fake/1'])
  })

  it('if it cannot be read, it says so and the app carries on with the VillApps look', async () => {
    const fake = new FakeEngine()
    fake.brandFailure = { status: 500, code: 'internal_error', message: 'Boom.' }
    renderApp(fake)
    expect(await screen.findByText('The company brand could not be read.')).toBeInTheDocument()
    expect(screen.getByText('VillApps')).toBeInTheDocument()
  })

  it('a logo that does not arrive is reported, and the company still shows', async () => {
    const fake = new FakeEngine()
    fake.brand = brand({ company: 'Panadería Lucero', logo: { ...LOGO } })
    renderApp(fake)
    expect(await screen.findByText('The company brand could not be read.')).toBeInTheDocument()
    expect(screen.getByText('Panadería Lucero')).toBeInTheDocument()
  })

  it('the page only reads it: there is no brand write', async () => {
    const fake = new FakeEngine()
    fake.brand = brand({ company: 'Panadería Lucero', color: '#e2001a' })
    renderApp(fake)
    await screen.findByText('Panadería Lucero')
    expect(fake.requests.filter((r) => r.path.includes('/brand')).every((r) => r.method === 'GET')).toBe(true)
  })
})
