import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useT } from './i18n/I18n'

interface Props {
  /** Which piece it is (`screen app.project_plan`, `field type app.semaforo`), to say so in the notice. */
  name: string
  /** When it changes, the boundary re-arms (a fixed file is tried again). */
  resetKey?: unknown
  children: ReactNode
  /** How the failure looks; by default, a notice inside the piece. */
  fallback?: (error: Error, name: string) => ReactNode
  /** Called before retrying (e.g. to release a half-loaded module). */
  onRetry?: () => void
  /** Called when the piece fails. */
  onError?: (error: Error) => void
  /** Rendered next to the notice while the piece is failed. */
  whileFailed?: ReactNode
}

interface State {
  error: Error | null
  resetKey: unknown
}

/**
 * Each piece of the app's code (a custom view, the editor or the cell of a field type) runs inside its own
 * boundary: if it fails, it shows its error in its place and the rest of the app carries on.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.resetKey) return { error: null, resetKey: props.resetKey }
    return null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[villapps] falló ${this.props.name}:`, error, info.componentStack)
    this.props.onError?.(error)
  }

  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback(this.state.error, this.props.name)
      return (
        <>
          {this.props.whileFailed}
          <PieceFailed name={this.props.name} error={this.state.error} onRetry={this.retry} />
        </>
      )
    }
    return this.props.children
  }

  private retry = () => {
    this.props.onRetry?.()
    this.setState({ error: null })
  }
}

function PieceFailed(props: { name: string; error: Error; onRetry: () => void }) {
  const t = useT()
  return (
    <div className="piece-failed" role="alert">
      <strong>{t('piece.failed', { name: props.name })}</strong>
      <pre>{props.error.message}</pre>
      <button type="button" onClick={props.onRetry}>
        {t('piece.retry')}
      </button>
    </div>
  )
}
