import { RefreshCw, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

interface AIBadgeProps {
  label?: string
  model?: string
  onRegenerate?: () => void
  regenerating?: boolean
  className?: string
}

export function AIBadge({
  label = 'AI-generated',
  model,
  onRegenerate,
  regenerating = false,
  className,
}: AIBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:border-brand-400/30 dark:bg-brand-500/15 dark:text-brand-300',
        className,
      )}
      title={model ? `Generated using ${model}` : undefined}
    >
      <Sparkles size={11} className="shrink-0" />
      <span>{label}</span>
      {onRegenerate && (
        <button
          type="button"
          onClick={onRegenerate}
          disabled={regenerating}
          aria-label="Regenerate AI output"
          className="ml-0.5 inline-flex items-center gap-1 rounded-full border border-brand-200/80 bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-50 dark:border-brand-400/30 dark:text-brand-200 dark:hover:bg-brand-500/25"
        >
          <RefreshCw size={10} className={cn(regenerating && 'animate-spin')} />
          Regenerate
        </button>
      )}
    </span>
  )
}
