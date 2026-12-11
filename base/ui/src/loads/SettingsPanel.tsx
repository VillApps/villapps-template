import { useEffect, useId, useState, type ReactNode } from 'react'
import { EngineError, type LoadSettings, type LoadSettingsView, type LoadsApi } from '../../../sdk'
import { useT } from '../i18n/I18n'
import { EngineErrorNotice } from '../permissions/EngineErrorNotice'
import { useAtomLabels } from '../permissions/labels'
import { draftOf, NO_THOUSANDS, settingsOf, TAB, type ColumnDraft, type SettingsDraft } from './settings'

const EMPTY_COLUMN: ColumnDraft = { from: '', formats: '', decimal: '', thousands: '', yes: '', no: '' }

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, hintId: string | undefined) => ReactNode }) {
  const id = useId()
  return (
    <div className="load-setting">
      <label htmlFor={id}>{label}</label>
      {children(id, hint ? `${id}-h` : undefined)}
      {hint ? <span className="muted" id={`${id}-h`}>{hint}</span> : null}
    </div>
  )
}

interface Props {
  api: LoadsApi
  load: string
  screen: string
  /** Settings put in from a test proposal, not saved. */
  draft: LoadSettings | null
  onDraft: (settings: LoadSettings | null) => void
  onTry: (settings: LoadSettings) => void
  onSaved: () => void
}

/** How the file is read on this machine, without touching the app's files. Empty is what the load says. */
export function SettingsPanel({ api, load, screen, draft, onDraft, onTry, onSaved }: Props) {
  const t = useT()
  const labels = useAtomLabels()
  const [view, setView] = useState<LoadSettingsView | null>(null)
  const [form, setForm] = useState<SettingsDraft | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    api
      .settings(load)
      .then((v) => !cancelled && setView(v))
      .catch((e) => !cancelled && setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e))))
    return () => {
      cancelled = true
    }
  }, [api, load])
  const base = draft ?? view?.settings ?? null
  useEffect(() => {
    if (base) setForm(draftOf(base))
  }, [base])
  if (!view || !form) return error ? <EngineErrorNotice error={error} /> : <p className="muted">{t('list.loading')}</p>
  const declared = draftOf(view.declared)
  const set = (patch: Partial<SettingsDraft>) => {
    setSaved(false)
    setForm({ ...form, ...patch })
  }
  const setColumn = (field: string, patch: Partial<ColumnDraft>) => set({ columns: { ...form.columns, [field]: { ...(form.columns[field] ?? EMPTY_COLUMN), ...patch } } })
  const save = async (settings: LoadSettings) => {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      setView(await api.saveSettings(load, settings))
      onDraft(null)
      setSaved(true)
      onSaved()
    } catch (e) {
      setError(e instanceof EngineError ? e : new EngineError(0, 'unreachable', String(e)))
    } finally {
      setBusy(false)
    }
  }
  const text = (label: string, value: string, says: string, onChange: (v: string) => void, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id, h) => <input id={id} aria-describedby={h} className="control" dir="auto" value={value} placeholder={says} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
  const decimals: Array<[string, string]> = [['.', '1.5'], [',', '1,5']]
  const thousands: Array<[string, string]> = [[',', '1,000'], ['.', '1.000'], [' ', '1 000'], ["'", "1'000"], [NO_THOUSANDS, '1000']]
  const select = (label: string, value: string, says: string, options: Array<[string, string]>, onChange: (v: string) => void) => (
    <Field label={label}>
      {(id) => (
        <select id={id} className="control" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t('load.settings.declared', { value: options.find(([v]) => v === says)?.[1] ?? '—' })}</option>
          {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      )}
    </Field>
  )
  const yesNo: Array<[string, string]> = [['true', t('field.boolean.yes')], ['false', t('field.boolean.no')]]
  const settings = settingsOf(form, base ?? {})
  const fields = [...new Set([...Object.keys(declared.columns), ...Object.keys(form.columns)])]
  return (
    <form
      className="load-settings"
      aria-label={t('load.settings.title')}
      onSubmit={(e) => {
        e.preventDefault()
        void save(settings)
      }}
    >
      <p className="muted">{t('load.settings.about')}</p>
      {draft ? <p className="banner banner-warn" role="status">{t('load.settings.draft')}</p> : null}
      <fieldset>
        <legend>{t('load.settings.file')}</legend>
        {text(t('load.settings.file_pattern'), form.file_pattern, declared.file_pattern, (file_pattern) => set({ file_pattern }), t('load.settings.file_pattern.hint'))}
        <Field label={t('load.settings.sheet_by')}>
          {(id) => (
            <select id={id} className="control" value={form.sheetBy} onChange={(e) => set({ sheetBy: e.target.value as 'name' | 'position' })}>
              <option value="name">{t('load.settings.sheet_name')}</option>
              <option value="position">{t('load.settings.sheet_position')}</option>
            </select>
          )}
        </Field>
        {text(t('load.settings.sheet'), form.sheet, declared.sheet, (sheet) => set({ sheet }))}
        {text(t('load.settings.header_row'), form.header_row, declared.header_row || '1', (header_row) => set({ header_row: header_row.replace(/\D/g, '') }))}
        {text(t('load.settings.delimiter'), form.delimiter, declared.delimiter || ',', (delimiter) => set({ delimiter }), t('load.settings.delimiter.hint', { tab: TAB }))}
        {text(t('load.settings.encoding'), form.encoding, declared.encoding || 'utf-8', (encoding) => set({ encoding }))}
      </fieldset>
      <fieldset>
        <legend>{t('load.settings.values')}</legend>
        {select(t('load.settings.decimal'), form.decimal, declared.decimal, decimals, (decimal) => set({ decimal }))}
        {select(t('load.settings.thousands'), form.thousands, declared.thousands, thousands, (v) => set({ thousands: v }))}
        {select(t('load.settings.parentheses'), form.parentheses_negative, declared.parentheses_negative, yesNo, (parentheses_negative) => set({ parentheses_negative }))}
        {select(t('load.settings.trailing_sign'), form.trailing_sign, declared.trailing_sign, yesNo, (trailing_sign) => set({ trailing_sign }))}
        {select(t('load.settings.percent'), form.percent, declared.percent, yesNo, (percent) => set({ percent }))}
        {text(t('load.settings.yes'), form.yes, declared.yes, (yes) => set({ yes }), t('load.settings.words.hint'))}
        {text(t('load.settings.no'), form.no, declared.no, (no) => set({ no }), t('load.settings.words.hint'))}
      </fieldset>
      {fields.map((field) => {
        const c = form.columns[field] ?? EMPTY_COLUMN
        const d = declared.columns[field] ?? EMPTY_COLUMN
        return (
          <fieldset key={field} data-field={field}>
            <legend>{t('load.settings.column', { field: labels.fieldTitle(screen, field) })}</legend>
            {text(t('load.settings.from'), c.from, d.from, (from) => setColumn(field, { from }))}
            {text(t('load.settings.formats'), c.formats, d.formats, (formats) => setColumn(field, { formats }), t('load.settings.formats.hint'))}
            {select(t('load.settings.decimal'), c.decimal, d.decimal, decimals, (decimal) => setColumn(field, { decimal }))}
            {select(t('load.settings.thousands'), c.thousands, d.thousands, thousands, (v) => setColumn(field, { thousands: v }))}
            {text(t('load.settings.yes'), c.yes, d.yes, (yes) => setColumn(field, { yes }))}
            {text(t('load.settings.no'), c.no, d.no, (no) => setColumn(field, { no }))}
          </fieldset>
        )
      })}
      {error ? <EngineErrorNotice error={error} /> : null}
      {saved ? <p className="banner banner-ok" role="status">{t('load.settings.saved')}</p> : null}
      <div className="load-buttons">
        <button type="button" onClick={() => onTry(settings)}>{t('load.settings.try')}</button>
        <button type="submit" className="primary" disabled={busy}>{t('load.settings.save')}</button>
        <button type="button" disabled={busy || Object.keys(view.settings).length === 0} onClick={() => void save({})}>{t('load.settings.remove')}</button>
      </div>
    </form>
  )
}
