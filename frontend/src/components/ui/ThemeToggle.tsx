import { Monitor, Moon, Rows3, Sun } from 'lucide-react'
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext'
import { cn } from '@/lib/utils'

interface ThemeToggleProps {
  compact?: boolean
  showDensity?: boolean
  className?: string
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export function ThemeToggle({ compact = false, showDensity = false, className }: ThemeToggleProps) {
  const { theme, density, setTheme, cycleTheme, toggleDensity } = useTheme()

  if (compact) {
    const ActiveIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor
    return (
      <button
        type="button"
        onClick={cycleTheme}
        aria-label={`Theme: ${theme}. Click to cycle theme`}
        title={`Theme: ${theme} (click to switch)`}
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground transition hover:border-brand-300 hover:bg-accent hover:text-foreground',
          className,
        )}
      >
        <ActiveIcon size={16} />
      </button>
    )
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <div
        role="group"
        aria-label="Color theme"
        className="inline-flex rounded-xl border border-border bg-surface-raised p-0.5"
      >
        {OPTIONS.map((opt) => {
          const Icon = opt.icon
          const active = theme === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setTheme(opt.value)}
              aria-pressed={active}
              title={`${opt.label} theme`}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition',
                active
                  ? 'bg-surface text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon size={13} />
              <span>{opt.label}</span>
            </button>
          )
        })}
      </div>

      {showDensity && (
        <button
          type="button"
          onClick={toggleDensity}
          aria-pressed={density === 'compact'}
          title="Toggle table & card density (comfortable / compact)"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold transition hover:border-brand-300',
            density === 'compact' ? 'text-brand-600 dark:text-brand-300' : 'text-muted-foreground',
          )}
        >
          <Rows3 size={13} />
          <span className="capitalize">{density}</span>
        </button>
      )}
    </div>
  )
}
