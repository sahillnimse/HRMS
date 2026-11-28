import { useEffect } from 'react'
import { Keyboard, X } from 'lucide-react'

interface KeyboardShortcutsModalProps {
  open: boolean
  onClose: () => void
}

const SHORTCUTS = [
  { keys: ['Ctrl / ⌘', 'K'], description: 'Open Command Palette (search candidates, jobs, actions)' },
  { keys: ['Ctrl / ⌘', 'B'], description: 'Collapse or expand left navigation sidebar' },
  { keys: ['?'], description: 'Show this keyboard shortcuts reference' },
  { keys: ['Esc'], description: 'Close active dialog, drawer, or command palette' },
]

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="relative w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl animate-scale-in"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Keyboard size={18} className="text-brand-600 dark:text-brand-400" />
            <h2 className="font-display text-base font-bold text-foreground">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="rounded-lg p-1 text-muted-foreground hover:bg-surface-raised hover:text-foreground"
          >
            <X size={18} />
          </button>
        </div>

        <ul className="mt-4 divide-y divide-border text-sm">
          {SHORTCUTS.map((sc) => (
            <li key={sc.description} className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-xs text-muted-foreground">{sc.description}</span>
              <span className="flex shrink-0 items-center gap-1">
                {sc.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-md border border-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
