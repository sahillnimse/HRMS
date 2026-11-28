import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, Home, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'

interface ErrorBoundaryProps {
  children: ReactNode
  scope?: string
  compact?: boolean
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error boundary isolates route crashes without leaking PII to console
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' })
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div
        role="alert"
        className={
          this.props.compact
            ? 'rounded-2xl border border-red-200 bg-surface p-6 text-center shadow-card dark:border-red-500/30'
            : 'mx-auto my-12 max-w-lg rounded-2xl border border-border bg-surface p-8 text-center shadow-card'
        }
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400">
          <AlertTriangle size={22} />
        </div>
        <h2 className="font-display text-lg font-bold text-foreground">
          {this.props.scope ? `Something went wrong in ${this.props.scope}` : 'Something went wrong'}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{this.state.message}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button size="sm" onClick={this.handleReset}>
            <RefreshCw size={14} />
            Try Again
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              window.location.assign('/')
            }}
          >
            <Home size={14} />
            Go to Dashboard
          </Button>
        </div>
      </div>
    )
  }
}
