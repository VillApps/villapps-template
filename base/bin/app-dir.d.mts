export const EXAMPLE_FOLDER: string
export function hasOwnApp(root: string): boolean
export function resolveTarget(options: { root: string; example?: boolean }): { kind: 'app' | 'example' | 'none'; folder: string; appDir: string }
export function bareCopyMessage(say: (es: string, en: string, env?: Record<string, string | undefined>) => string, env?: Record<string, string | undefined>): string
