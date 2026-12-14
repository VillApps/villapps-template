import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { EngineError, PIECES_CAPABILITY, type Brand, type BrandLogo } from '../../../sdk'
import { useChangeCounters, useEngine } from '../engine/EngineContext'
import { useT } from '../i18n/I18n'
import { brandVariables } from './color'

interface BrandValue {
  brand: Brand | null
  error: EngineError | null
}

const BrandContext = createContext<BrandValue>({ brand: null, error: null })

/**
 * The app's current brand (the owner's wins over the one in `app/`; the engine decides). Here it is only read and shown:
 * the owner sets it on an engine screen. It is re-read on every notice that something in the app changed.
 */
export function BrandProvider({ children }: { children: ReactNode }) {
  const { client, appId, info, atoms, loading } = useEngine()
  const { resyncVersion } = useChangeCounters()
  const [value, setValue] = useState<BrandValue>({ brand: null, error: null })
  const served = (info?.capabilities.includes(PIECES_CAPABILITY) ?? false) && !loading

  useEffect(() => {
    if (!served) return
    let cancelled = false
    client.getBrand(appId).then(
      (brand) => {
        if (!cancelled) setValue({ brand, error: null })
      },
      (error) => {
        if (!cancelled) setValue({ brand: null, error: error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [client, appId, served, atoms, resyncVersion])

  // The colors go as variables on the root: `styles.css` says what each one paints and in which theme.
  const { brand } = value
  useEffect(() => {
    const root = document.documentElement.style
    const variables = brandVariables(brand)
    for (const [name, color] of Object.entries(variables)) root.setProperty(name, color)
    return () => {
      for (const name of Object.keys(variables)) root.removeProperty(name)
    }
  }, [brand])

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>
}

/**
 * The VillApps mark: the black-sheet logo and the name, always on top. It is drawn with CSS classes (ink and the color
 * over ink), so it follows the theme and never takes the app's accent.
 */
export function VillAppsMark() {
  return (
    <div className="villapps-mark">
      <svg className="villapps-logo" viewBox="0 0 40 40" width="30" height="30" aria-hidden="true" focusable="false">
        <path className="villapps-logo-back" d="M34 9h5v30H9v-5h25z" />
        <path className="villapps-logo-front" d="M1 1h32v32H1z" />
        <path className="villapps-logo-letter" d="M8 8h5.6L17 19.5 20.4 8H26l-6.1 18.5h-5.8z" />
      </svg>
      <span className="villapps-name">VillApps</span>
    </div>
  )
}

/** The client's brand, below the VillApps one: their logo and company name. With neither, it does not show. */
export function ClientBrand() {
  const { brand, error } = useContext(BrandContext)
  const t = useT()
  const logo = useLogo(brand?.logo ?? null)
  const failed = error ?? logo.error
  return (
    <>
      {brand && (brand.logo || brand.company) ? (
        <div className="client-brand" data-origin={brand.origin}>
          {logo.url ? <img className="client-logo" src={logo.url} alt={brand.company ? '' : t('brand.logo')} /> : null}
          {brand.company ? <span className="client-company">{brand.company}</span> : null}
        </div>
      ) : null}
      {failed ? (
        <p className="muted brand-failure" role="note" title={failed.message}>
          {t('brand.failed')}
        </p>
      ) : null}
    </>
  )
}

/**
 * The logo as an image: its bytes in a `blob:` with the type the engine states, since it checked them. Its SVG is never put
 * inside the page; in an `<img>` nothing of it runs.
 */
function useLogo(logo: BrandLogo | null): { url: string | null; error: EngineError | null } {
  const { client, appId } = useEngine()
  const [state, setState] = useState<{ url: string | null; error: EngineError | null }>({ url: null, error: null })
  const sha = logo?.sha256
  const type = logo?.type
  useEffect(() => {
    setState({ url: null, error: null })
    if (!sha || !type) return
    let cancelled = false
    let url: string | null = null
    client.getBrandLogo(appId).then(
      (bytes) => {
        if (cancelled) return
        url = URL.createObjectURL(new Blob([bytes], { type }))
        setState({ url, error: null })
      },
      (error) => {
        if (!cancelled) setState({ url: null, error: error instanceof EngineError ? error : new EngineError(0, 'unreachable', String(error)) })
      },
    )
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [client, appId, sha, type])
  return state
}
