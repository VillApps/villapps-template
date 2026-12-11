import type { FieldEditorProps } from '../../ui/src/field-types'
import { FileEditor } from '../../ui/src/fields/FileEditor'

export default function DocumentEditor(props: FieldEditorProps) {
  return <FileEditor kind="file" {...props} />
}
