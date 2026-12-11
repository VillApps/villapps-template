import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { EngineError, type LayoutBlock, type LayoutPart, type PlacedBlock } from '../../../sdk'
import { useAiPerson } from '../ai-person/AiPerson'
import { useEngine } from '../engine/EngineContext'
import { useT } from '../i18n/I18n'
import { DetailLine, EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { cellsOf, heightInPx, moveBlock, resizeBlock, setHidden, stepBlock, stretchBlock, whyNotHide, type Step } from './layout'
import { useLayout } from './layouts'

interface Props {
  screenId: string
  part: LayoutPart
  /** What it starts from: the current layout or the default arrangement. */
  start: PlacedBlock[]
  available: LayoutBlock[]
  labelOf: (block: string) => string
  /** There is an owner's layout that can be removed. */
  owned: boolean
  /** When finished: the notice of what happened, or `null` if cancelled. */
  onDone: (notice: string | null) => void
}

const isRtl = (element: Element | null) => element !== null && getComputedStyle(element).direction === 'rtl'

/** The owner arranges the blocks: by dragging, stretching or with the arrow keys. Nothing is saved until they save. */
export function LayoutEditor({ screenId, part, start, available, labelOf, owned, onDone }: Props) {
  const { client, appId } = useEngine()
  const { put } = useLayout(screenId)
  const { bridge } = useAiPerson()
  useEffect(() => bridge.registerBusy(), [bridge])
  const t = useT()
  const id = useId()
  const canvas = useRef<HTMLDivElement>(null)
  const [blocks, setBlocks] = useState(start)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<EngineError | null>(null)
  const [told, setTold] = useState('')
  const stopDrag = useRef<(() => void) | null>(null)
  useEffect(() => () => stopDrag.current?.(), [])

  const minOf = (name: string) => available.find((a) => a.block === name)?.min_height ?? 2
  // Only what has its box in the layout it started from can be arranged.
  const shown = available.filter((a) => blocks.some((b) => b.block === a.block))
  const boxOf = (name: string) => blocks.find((b) => b.block === name)!
  const take = (next: PlacedBlock[], name: string) => {
    setBlocks(next)
    const b = next.find((one) => one.block === name)!
    setTold(t('layout.position', { label: labelOf(name), from: b.x + 1, to: b.x + b.width, row: b.y + 1, height: b.height }))
  }

  const drag = (event: PointerEvent, name: string, how: 'move' | 'resize') => {
    if (event.button !== 0 || busy) return
    event.preventDefault()
    stopDrag.current?.()
    const from = { x: event.pageX, y: event.pageY, blocks }
    const origin = boxOf(name)
    const width = canvas.current!.getBoundingClientRect().width
    const rtl = isRtl(canvas.current)
    const move = (e: globalThis.PointerEvent) => {
      const { columns, rows } = cellsOf(part, e.pageX - from.x, e.pageY - from.y, width, rtl)
      take(
        how === 'move'
          ? moveBlock(part, from.blocks, name, origin.x + columns, origin.y + rows)
          : resizeBlock(part, from.blocks, name, origin.width + columns, origin.height + rows, minOf(name)),
        name,
      )
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', undo)
      window.removeEventListener('keydown', escape)
      stopDrag.current = null
    }
    const undo = () => {
      stop()
      setBlocks(from.blocks)
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') undo()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', undo)
    window.addEventListener('keydown', escape)
    stopDrag.current = stop
  }

  const stepOf = (event: KeyboardEvent): Step | null => {
    const rtl = isRtl(canvas.current)
    switch (event.key) {
      case 'ArrowRight':
        return rtl ? 'start' : 'end'
      case 'ArrowLeft':
        return rtl ? 'end' : 'start'
      case 'ArrowUp':
        return 'up'
      case 'ArrowDown':
        return 'down'
      default:
        return null
    }
  }
  const key = (event: KeyboardEvent, name: string, how: 'move' | 'resize') => {
    const step = stepOf(event)
    if (!step) return
    event.preventDefault()
    take(how === 'move' ? stepBlock(part, blocks, name, step) : stretchBlock(part, blocks, name, step, minOf(name)), name)
  }

  const send = async (how: 'save' | 'reset') => {
    setBusy(true)
    setError(null)
    try {
      const layout = how === 'save' ? await client.setLayout(appId, screenId, { [part]: blocks }) : await client.resetLayout(appId, screenId, part)
      put(layout)
      onDone(t(how === 'save' ? 'layout.saved' : 'layout.was_reset'))
    } catch (e) {
      setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
      setBusy(false)
    }
  }

  // A problem the engine points to with its place in what was sent (`/form/3`) is reported with the block's name.
  const blockAt = (field: string | null | undefined) => {
    const at = new RegExp(`^/${part}/(\\d+)`).exec(field ?? '')
    return at ? blocks[Number(at[1])]?.block : undefined
  }
  const wrong = new Set((error?.details ?? []).map((d) => blockAt(d.field)))
  const bottom = blocks.reduce((m, b) => Math.max(m, b.y + b.height), 0)

  return (
    <section className="layout-editor" aria-label={t(`layout.arrange.${part}`)} data-part={part}>
      <div className="layout-bar">
        <div className="layout-help" id={`${id}-help`}>
          <p>{t('layout.help')}</p>
          <p>{t('layout.keys')}</p>
          {part === 'form' ? <p>{t('layout.hide_note')}</p> : null}
        </div>
        {owned ? (
          <button type="button" disabled={busy} onClick={() => send('reset')}>
            {t('layout.reset')}
          </button>
        ) : null}
        <button type="button" disabled={busy} onClick={() => onDone(null)}>
          {t('form.cancel')}
        </button>
        <button type="button" className="primary" disabled={busy} onClick={() => send('save')}>
          {busy ? t('form.saving') : t('form.save')}
        </button>
      </div>
      {error ? (
        error.details.some((d) => blockAt(d.field)) ? (
          <div className="banner banner-error" role="alert" data-code={error.code}>
            <strong>{error.message}</strong>
            <ul>
              {error.details.map((d, i) => {
                const name = blockAt(d.field)
                return (
                  <li key={i}>
                    {name ? <span className="atom-name">{labelOf(name)}: </span> : null}
                    <DetailLine detail={d} />
                  </li>
                )
              })}
            </ul>
          </div>
        ) : (
          <EngineErrorNotice error={error} />
        )
      ) : null}
      <div className="layout-scroll">
        <div className="layout-canvas" ref={canvas} style={{ blockSize: `${heightInPx(part, bottom)}px` }}>
          {shown.map((a) => {
            const b = boxOf(a.block)
            const label = labelOf(a.block)
            const why = b.hidden ? null : whyNotHide(blocks, a)
            const whyId = `${id}-${a.block}-why`
            return (
              <div
                key={a.block}
                role="group"
                aria-label={label}
                className={`layout-block${b.hidden ? ' is-hidden' : ''}${wrong.has(a.block) ? ' is-wrong' : ''}`}
                data-block={a.block}
                style={{ '--col': b.x + 1, '--row': b.y + 1, '--columns': b.width, '--rows': b.height } as CSSProperties}
                onPointerDown={(e) => {
                  if (!(e.target as Element).closest('[data-no-drag]')) drag(e, a.block, 'move')
                }}
              >
                <span className="layout-block-label">{label}</span>
                {b.hidden ? <span className="layout-chip">{t('layout.hidden')}</span> : null}
                <span className="layout-controls">
                  <button type="button" className="layout-handle" aria-label={t('layout.move', { label })} aria-describedby={`${id}-help`} disabled={busy} onKeyDown={(e) => key(e, a.block, 'move')}>
                    <span aria-hidden="true">✥</span>
                  </button>
                  <button
                    type="button"
                    data-no-drag
                    aria-label={t(b.hidden ? 'layout.show_block' : 'layout.hide_block', { label })}
                    aria-describedby={why ? whyId : undefined}
                    title={why ? t(`layout.fixed.${why}`) : undefined}
                    disabled={busy}
                    aria-disabled={why !== null}
                    onClick={() => (why ? setTold(t(`layout.fixed.${why}`)) : setBlocks(setHidden(blocks, a.block, !b.hidden)))}
                  >
                    {t(b.hidden ? 'layout.show' : 'layout.hide')}
                  </button>
                  {why ? (
                    <span id={whyId} hidden>
                      {t(`layout.fixed.${why}`)}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  data-no-drag
                  className="layout-stretch"
                  aria-label={t('layout.resize', { label })}
                  aria-describedby={`${id}-help`}
                  disabled={busy}
                  onPointerDown={(e) => drag(e, a.block, 'resize')}
                  onKeyDown={(e) => key(e, a.block, 'resize')}
                >
                  <span aria-hidden="true">◢</span>
                </button>
              </div>
            )
          })}
        </div>
      </div>
      <p className="layout-told" role="status">
        {told}
      </p>
    </section>
  )
}
