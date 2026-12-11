import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { useT } from '../i18n/I18n'
import { Button } from './Button'
import type { StepsProps } from './types'
import './steps.css'

/**
 * A task in steps: one step at a time with "step n of N", Back and Next (Finish on the last one). Every step stays
 * mounted and only the current one is shown, so what was written in a step is still there when going back.
 */
export function Steps({ steps, onFinish }: StepsProps) {
  const t = useT()
  const hintId = useId()
  const [index, setIndex] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  // Once finished, Finish stays off (until the person goes back a step), so a second Enter, a held key or a double
  // click never finishes twice: a finish usually saves something. To start the task again, the view mounts the steps
  // again (a new `key`).
  const [finished, setFinished] = useState(false)
  const finishing = useRef(false)
  // If the steps shrink below the current one, the last one that is left is shown.
  const current = Math.min(index, steps.length - 1)

  // Landing on a new step puts the focus on its title, so keyboard and screen-reader users start reading there.
  useEffect(() => {
    if (!moved.current) return
    heading.current?.focus()
  }, [current])

  const step = steps[current]
  if (!step) return null

  const last = current === steps.length - 1
  const blocked = step.canContinue === false

  function go(to: number, event?: MouseEvent<HTMLButtonElement>) {
    // The second click of a double click (detail 2 or more) would land on the next step's button: it is not a step more.
    if (event && event.detail > 1) return
    moved.current = true
    finishing.current = false
    setFinished(false)
    setIndex(to)
  }

  function finish(event: MouseEvent<HTMLButtonElement>) {
    // The second click of a double click on Next lands on Finish (the same button): it is not a finish.
    if (event.detail > 1 || finishing.current) return
    finishing.current = true
    setFinished(true)
    // Finish turns off: the focus goes to the step's title instead of being lost.
    heading.current?.focus()
    onFinish()
  }

  return (
    <section className="steps">
      <header className="steps-header">
        <p className="steps-position">{t('pieces.steps.position', { n: current + 1, total: steps.length })}</p>
        <h2 className="steps-title" ref={heading} tabIndex={-1}>
          {step.title}
        </h2>
      </header>
      <div className="steps-body">
        {steps.map((each, i) => (
          <div key={i} hidden={i !== current}>
            {each.content}
          </div>
        ))}
      </div>
      {blocked && (
        <p className="steps-hint" id={hintId}>
          {t('pieces.steps.incomplete')}
        </p>
      )}
      <footer className="steps-footer">
        {current > 0 && <Button onClick={(event) => go(current - 1, event)}>{t('pieces.steps.back')}</Button>}
        {last ? (
          <Button kind="primary" disabled={blocked || finished} aria-describedby={blocked ? hintId : undefined} onClick={finish}>
            {t('pieces.steps.finish')}
          </Button>
        ) : (
          <Button kind="primary" disabled={blocked} aria-describedby={blocked ? hintId : undefined} onClick={(event) => go(current + 1, event)}>
            {t('pieces.steps.next')}
          </Button>
        )}
      </footer>
    </section>
  )
}
