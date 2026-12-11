import type { FieldEditorProps } from '../../ui/src/field-types'
import { FileEditor } from '../../ui/src/fields/FileEditor'

export default function AudioEditor(props: FieldEditorProps) {
  return <FileEditor kind="audio" {...props} />
}
