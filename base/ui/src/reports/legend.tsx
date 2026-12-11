import { useState } from 'react'
import { useT } from '../i18n/I18n'

// The legend: with `onToggle`, each entry is a button that turns its series (or slice) off and on, as in the previous
// app. What is turned off is remembered by identity while the chart stays on screen, even if its data is re-read.

export interface LegendItem {
  /** Identity of the entry (the series or the key); by default, its position. */
  id?: string
  name: string
  color: string
}

export interface LegendState {
  isHidden: (id: string) => boolean
  toggle: (id: string) => void
  hidden: ReadonlySet<string>
}

export function useLegend(): LegendState {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set())
  return {
    hidden,
    isHidden: (id) => hidden.has(id),
    toggle: (id) =>
      setHidden((old) => {
        const next = new Set(old)
        if (!next.delete(id)) next.add(id)
        return next
      }),
  }
}

/** A legend with a single element is not drawn, unless it is turned off: there is always a way to see it again. Without `state`, it is read-only. */
export function Legend({ items, state }: { items: LegendItem[]; state?: LegendState }) {
  const t = useT()
  const allHidden = state !== undefined && items.every((item, i) => state.isHidden(item.id ?? String(i)))
  if (items.length < 2 && !(items.length === 1 && allHidden)) return null
  return (
    <>
      <ul className="chart-legend" aria-label={t('report.legend')}>
        {items.map((item, i) => {
          const id = item.id ?? String(i)
          const swatch = <span className="chart-swatch" style={{ background: item.color }} aria-hidden="true" />
          return (
            <li key={id}>
              {state ? (
                <button type="button" className="chart-legend-toggle" aria-pressed={!state.isHidden(id)} title={t(state.isHidden(id) ? 'report.legend.show' : 'report.legend.hide', { what: item.name })} onClick={() => state.toggle(id)}>
                  {swatch}
                  <span className="chart-legend-name">{item.name}</span>
                </button>
              ) : (
                <>
                  {swatch}
                  {item.name}
                </>
              )}
            </li>
          )
        })}
      </ul>
      {allHidden ? <p className="muted chart-note" role="status">{t('report.legend.all_hidden')}</p> : null}
    </>
  )
}
