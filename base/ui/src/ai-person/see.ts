import { SEE_LIMITS, type WindowForm, type WindowList, type WindowView } from '../../../sdk'
import type { PersonBridge } from './bridge'

// What the person has on screen, said as data (`see`). It only comes from what the page painted: what the engine
// did not send (what is withheld) is not here. What belongs to a custom view is not read: it is app code.

/** Trims a text to its cap and says whether it trimmed it. */
export function cutText(text: string, max: number): { text: string; cut: boolean } {
  const chars = [...text]
  return chars.length > max ? { text: chars.slice(0, max).join(''), cut: true } : { text, cut: false }
}

const squeeze = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim()

/** Joins the trims of several texts. */
export class Cutter {
  cut = false
  text(value: string | null | undefined, max: number): string {
    const out = cutText(squeeze(value), max)
    this.cut ||= out.cut
    return out.text
  }
  list<T>(items: T[], max: number): T[] {
    if (items.length > max) this.cut = true
    return items.slice(0, max)
  }
}

/** The painted rows of a table, cell by cell, in the order of `columns` (the texts as they look). */
export function tableRows(root: ParentNode, columns: string[], cutter: Cutter): string[][] {
  const rows = cutter.list([...root.querySelectorAll('tbody > tr')], SEE_LIMITS.rows)
  return rows.map((row) => {
    const cells = new Map([...row.querySelectorAll(':scope > td[data-column]')].map((cell) => [cell.getAttribute('data-column'), cell]))
    return columns.map((column) => cutter.text(cells.get(column)?.textContent, SEE_LIMITS.cell))
  })
}

/** What a form field shows: what was chosen, what was typed or, if its editor is not a control, its text. */
export function fieldText(field: Element, words: { yes: string; no: string }): string {
  // A files field: the names of those it carries, without its notices or the capture controls.
  const files = field.querySelector('.file-editor')
  if (files) return [...files.querySelectorAll('.file-item:not(.removed) .file-name')].map((name) => squeeze(name.textContent)).join(', ')
  const select = field.querySelector('select')
  if (select) return select.value === '' ? '' : [...select.selectedOptions].map((o) => squeeze(o.textContent)).join(', ')
  const chips = [...field.querySelectorAll('.chips > li > span')]
  if (chips.length > 0) return chips.map((chip) => squeeze(chip.textContent)).join(', ')
  // A list of options with nothing chosen (multiple relation).
  if (field.querySelector('.options')) return ''
  const box = field.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (box) return box.checked ? words.yes : words.no
  const control = field.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type="file"]):not([type="hidden"]):not([type="search"]):not([type="password"]):not([type="radio"])')
  if (control) return control.value
  const copy = field.cloneNode(true) as Element
  for (const extra of copy.querySelectorAll('label, button, .field-error, .proposal-mark, input')) extra.remove()
  return squeeze(copy.textContent)
}

/** The errors, notices and dialogs in view, without those of a custom view or those its field already says. */
export function noticesInSight(root: ParentNode, cutter: Cutter): WindowView['notices'] {
  const KINDS = { alert: 'error', status: 'notice', dialog: 'dialog', alertdialog: 'dialog' } as const
  const selector = '[role="alert"], [role="status"], [role="dialog"], [role="alertdialog"]'
  const found = [...root.querySelectorAll(selector)].filter(
    (el) => !el.closest('[data-own-view]') && !el.closest('.field') && !el.parentElement?.closest(selector) && !el.closest('[hidden]') && squeeze(el.textContent) !== '',
  )
  return cutter.list(found, SEE_LIMITS.notices).map((el) => ({ kind: KINDS[el.getAttribute('role') as keyof typeof KINDS], text: cutter.text(noticeText(el), SEE_LIMITS.notice) }))
}

/** The text of a notice without its buttons, with a space between its parts. */
function noticeText(el: Element): string {
  const parts: string[] = []
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '')
    else if (node instanceof Element && node.tagName !== 'BUTTON') node.childNodes.forEach(walk)
  }
  walk(el)
  return parts.join(' ')
}

/** The window's complete report. */
export function seeWindow(bridge: PersonBridge, page: Document): WindowView {
  const cutter = new Cutter()
  const place = bridge.place
  const own = place?.kind === 'own_view'
  // What belongs to a custom view is not read, nor do the base pieces it mounts inside.
  const form = own ? null : bridge.form
  const listPart = own ? null : (bridge.list?.report() ?? null)
  const formPart = form?.report() ?? null
  const strip = <T extends { cut: boolean }>(part: T | null): Omit<T, 'cut'> | null => {
    if (!part) return null
    const { cut, ...rest } = part
    cutter.cut ||= cut
    return rest
  }
  const where = (): WindowView['place'] => {
    if (form) return { kind: 'form', screen: form.screen, title: cutter.text(form.title, SEE_LIMITS.label) }
    if (!place || place.kind === 'other') return { kind: 'other' }
    if (place.kind === 'view') return { kind: 'view', view: place.view, ...(place.title ? { title: cutter.text(place.title, SEE_LIMITS.label) } : {}) }
    return { kind: place.kind === 'own_view' ? 'own_view' : 'list', screen: place.screen, title: cutter.text(place.title, SEE_LIMITS.label) }
  }
  return {
    focused: page.hasFocus(),
    minimized: page.visibilityState === 'hidden',
    place: where(),
    list: strip(listPart) as WindowList | null,
    form: strip(formPart) as WindowForm | null,
    notices: noticesInSight(page, cutter),
    cut: cutter.cut,
  }
}
