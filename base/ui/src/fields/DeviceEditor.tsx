import { useEffect, useRef, useState } from 'react'
import { deviceOptions, hasDevices, latinInput, listenDevice, parseDeviceValue, readDevice, typedDeviceValue, EngineError, type DeviceReading, type DeviceState, type ErrorDetail } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import type { FieldEditorProps } from '../field-types'
import { useI18n, useT } from '../i18n/I18n'
import { leaveOnEnter, useTyped } from './hooks'
import { deviceText } from './texts'

// The device chosen for each field while the page is open, when several matched what it declares.
const chosen = new Map<string, string>()

type Panel =
  | { step: 'idle' }
  | { step: 'reading' }
  | { step: 'listening'; state: DeviceState['state']; last: DeviceReading | null }
  | { step: 'choose'; names: string[]; then: 'read' | 'listen' }
  | { step: 'failed'; message: string; details: ErrorDetail[] }
  | { step: 'ended' }

/**
 * The editor for `bluetooth` and `serial`: the device the field declares is read or listened to (according to `mode`), through this
 * machine's engine, or the value is typed. Nothing is saved until the person saves the record.
 */
export function DeviceEditor({ field, value, onChange, screenId, disabled, invalid, inputId, describedBy }: FieldEditorProps) {
  const t = useT()
  const { language } = useI18n()
  const { client, appId, info } = useEngine()
  const current = typeof value === 'string' ? value : ''
  const parsed = current === '' ? null : parseDeviceValue(current)
  const input = useTyped(value, (v) => (parseDeviceValue(v)?.format === 1 ? parseDeviceValue(v)!.text : v), onChange)
  const [panel, setPanel] = useState<Panel>({ step: 'idle' })
  const running = useRef<AbortController | null>(null)
  const key = `${appId} ${screenId ?? ''} ${field.name}`
  const [picked, setPicked] = useState<string | undefined>(() => chosen.get(key))

  // When the form closes (or becomes read-only) the device is released.
  const release = () => {
    running.current?.abort()
    running.current = null
  }
  useEffect(() => release, [])
  useEffect(() => {
    if (!disabled) return
    release()
    setPanel({ step: 'idle' })
  }, [disabled])

  const text = field.format === 'utf8' || field.format === 'text' || field.format === undefined
  const type = (raw: string) => {
    const shown = text || field.format === 'hex' ? raw : latinInput(raw)
    if (shown.trim() === '') return input.type(shown, '')
    // What is not in its format gets a stray comma: no literal accepts it, so the engine rejects it with the field and the rule.
    input.type(shown, typedDeviceValue(shown, field, new Date()) ?? `${shown},`)
  }
  const wrong = input.typing && input.text.trim() !== '' && typedDeviceValue(input.text, field, new Date()) === null
  const hintId = `${inputId}-hint`

  const forget = () => {
    chosen.delete(key)
    setPicked(undefined)
  }

  const run = async (what: 'read' | 'listen', device: string | undefined) => {
    release()
    const controller = new AbortController()
    running.current = controller
    const mine = () => running.current === controller
    const target = { screen: screenId!, field: field.name, device }
    try {
      if (what === 'read') {
        setPanel({ step: 'reading' })
        const reading = await readDevice(client, appId, target, controller.signal)
        if (!mine()) return
        input.settle()
        onChange(reading.value)
        setPanel({ step: 'idle' })
      } else {
        setPanel({ step: 'listening', state: 'searching', last: null })
        for await (const event of listenDevice(client, appId, target, controller.signal)) {
          if (!mine()) return
          setPanel((p) => {
            const last = p.step === 'listening' ? p.last : null
            return event.kind === 'state' ? { step: 'listening', state: event.state.state, last } : { step: 'listening', state: 'listening', last: event.reading }
          })
        }
        if (mine()) setPanel({ step: 'ended' })
      }
    } catch (error) {
      if (!mine()) return
      const names = deviceOptions(error)
      if (names.length > 0) setPanel({ step: 'choose', names, then: what })
      else if (error instanceof EngineError) setPanel({ step: 'failed', message: error.message, details: error.details })
      else setPanel({ step: 'failed', message: String(error), details: [] })
    } finally {
      if (mine()) running.current = null
    }
  }

  const choose = (name: string, then: 'read' | 'listen') => {
    chosen.set(key, name)
    setPicked(name)
    void run(then, name)
  }
  const stop = () => {
    release()
    setPanel({ step: 'idle' })
  }

  const available = screenId !== undefined && info !== null && hasDevices(info)
  const busy = panel.step === 'reading' || panel.step === 'listening'
  return (
    <div className="device-editor">
      <input
        className="control code-input"
        id={inputId}
        type="text"
        dir="ltr"
        inputMode={text || field.format === 'hex' ? 'text' : 'decimal'}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        aria-invalid={invalid || wrong || undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(' ')}
        value={input.text}
        onChange={(e) => type(e.target.value)}
        onKeyDown={leaveOnEnter}
      />
      <div id={hintId} className="muted" aria-live="polite">
        {wrong ? t(text ? 'device.invalid.text' : field.format === 'hex' ? 'device.invalid.hex' : 'device.invalid.number') : parsed ? <bdi>{deviceText(current, language, t, true)}</bdi> : null}
      </div>
      {available && !disabled ? (
        <div className="device-actions">
          {busy ? (
            <>
              <span role="status">{t(panel.step === 'reading' ? 'device.reading' : `device.state.${panel.state}`)}</span>
              {panel.step === 'listening' && panel.last ? <output className="device-live"><bdi>{panel.last.display}</bdi></output> : null}
              {panel.step === 'listening' ? (
                <button
                  type="button"
                  disabled={!panel.last}
                  onClick={() => {
                    input.settle()
                    onChange(panel.last!.value)
                    stop()
                  }}
                >
                  {t('device.take')}
                </button>
              ) : null}
              <button type="button" onClick={stop}>
                {t('device.stop')}
              </button>
            </>
          ) : panel.step === 'choose' ? (
            <div role="group" aria-label={t('device.choose')} className="device-choice">
              <span>{t('device.choose')}</span>
              {panel.names.map((name) => (
                <button type="button" key={name} onClick={() => choose(name, panel.then)}>
                  <bdi>{name}</bdi>
                </button>
              ))}
              <button type="button" onClick={stop}>
                {t('form.cancel')}
              </button>
            </div>
          ) : (
            <>
              <button type="button" onClick={() => void run(field.mode === 'listen' ? 'listen' : 'read', picked)}>
                {t(field.mode === 'listen' ? 'device.listen' : 'device.read')}
              </button>
              {picked ? (
                <>
                  <bdi className="muted">{picked}</bdi>
                  <button type="button" onClick={forget}>
                    {t('device.change')}
                  </button>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {panel.step === 'failed' ? (
        <div className="field-error" role="alert">
          <p>
            {panel.message} {panel.details[0] ? <code className="rule">{panel.details[0].rule}</code> : null}
          </p>
        </div>
      ) : panel.step === 'ended' ? (
        <p className="muted" role="status">
          {t('device.ended')}
        </p>
      ) : null}
    </div>
  )
}
