// Field types are found by being in their folder: `field-types/<id>/Editor.tsx` and `Cell.tsx`, in the base
// (`base/field-types/`) and in the app (`app/field-types/`). `@villapps-app` is the folder of the app that runs (`app/`, or
// the base's example if that is what was started). Each component is loaded separately, only when a field asks for it.
export type FieldTypeLoader = () => Promise<unknown>

export const editorLoaders: Record<string, FieldTypeLoader> = {
  ...import.meta.glob('../../field-types/*/Editor.tsx'),
  ...import.meta.glob('@villapps-app/field-types/*/Editor.tsx'),
}

export const cellLoaders: Record<string, FieldTypeLoader> = {
  ...import.meta.glob('../../field-types/*/Cell.tsx'),
  ...import.meta.glob('@villapps-app/field-types/*/Cell.tsx'),
}
