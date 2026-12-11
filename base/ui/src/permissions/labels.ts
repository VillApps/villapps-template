import { useCallback } from 'react'
import { screenOf, useAtomIndex, useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'

export interface AtomLabels {
  /** The title of a screen by its id (or the id if it is not found). */
  screenTitle: (screenId: string) => string
  /** The title of a field by its screen and name (or the name). */
  fieldTitle: (screenId: string, name: string) => string
  /** An atom reference (`action:app.notes.delete`) said in words, with the app's titles. */
  describe: (ref: string) => string
}

/** The titles of screens, fields and actions, in the person's language, to name what the engine denies. */
export function useAtomLabels(): AtomLabels {
  const index = useAtomIndex()
  const { atoms } = useEngine()
  const { text } = useI18n()
  const t = useT()
  const screenTitle = useCallback(
    (screenId: string) => {
      const screen = screenOf(index.screens.get(screenId))
      return (screen && text(screen.title)) || screenId
    },
    [index, text],
  )
  const fieldTitle = useCallback(
    (screenId: string, name: string) => {
      const field = screenOf(index.screens.get(screenId))?.fields?.find((f) => f.name === name)
      return (field && text(field.label)) || name
    },
    [index, text],
  )
  const describe = useCallback(
    (ref: string) => {
      const sep = ref.indexOf(':')
      const kind = ref.slice(0, sep)
      const id = ref.slice(sep + 1)
      const parts = id.split('.')
      if (kind === 'field' && parts.length === 3) return t('atom.field', { field: fieldTitle(`${parts[0]}.${parts[1]}`, parts[2]!), screen: screenTitle(`${parts[0]}.${parts[1]}`) })
      if (kind === 'action' && parts.length === 3) return t(`atom.action.${parts[2]}`, { screen: screenTitle(`${parts[0]}.${parts[1]}`) })
      if (kind === 'screen') return t('atom.screen', { screen: screenTitle(id) })
      const entry = atoms.find((a) => a.ref === ref)
      const title = (entry?.definition as { title?: string | Record<string, string> } | null)?.title
      return (title && text(title)) || id
    },
    [atoms, fieldTitle, screenTitle, t, text],
  )
  return { screenTitle, fieldTitle, describe }
}
