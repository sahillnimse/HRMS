import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

interface StatCardProps {
  label: string
  value: string | number
  badge?: string
  badgeTone?: 'brand' | 'success' | 'secondary' | 'warning' | 'destructive' | 'outline'
  delta?: { value: string; positive?: boolean }
  sparkline?: number[]
  icon?: LucideIcon
  iconTint?: string
  accentBar?: string
  to?: string
  loading?: boolean
  className?: string
}

function MiniSparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null
  const max = Math.max(...data, 1)
  const min = Math.min(...data, 0)
  const range = Math.max(1, max - min)
  const w = 88
  const h = 28
  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * w
      const y = h - ((val - min) / range) * (h - 6) - 3
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-20 shrink-0 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke="var(--chart-1)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

export function StatCard({
  label,
  value,
  badge,
  badgeTone = 'secondary',
  delta,
  sparkline,
  icon: Icon,
  iconTint = 'bg-brand-50 text-brand-600 ring-1 ring-brand-100 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-400/20',
  accentBar = 'from-brand-500 to-teal-400',
  to,
  loading,
  className,
}: StatCardProps) {
  const inner = (
    <div
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-card card-interactive',
        className,
      )}
    >
      <div
        className={cn(
          'absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-85 transition-opacity group-hover:opacity-100',
          accentBar,
        )}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {Icon && (
          <span
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110',
              iconTint,
            )}
          >
            <Icon size={18} />
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-end justify-between gap-3">
        {loading ? (
          <Skeleton className="h-8 w-24" />
        ) : (
          <p className="truncate font-display text-2xl font-bold tracking-tight text-foreground tabular-metric">
            {value}
          </p>
        )}
        {sparkline && sparkline.length >= 2 && <MiniSparkline data={sparkline} />}
      </div>

      {(badge || delta) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {delta && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-metric',
                delta.positive !== false
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
              )}
            >
              {delta.positive !== false ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
              {delta.value}
            </span>
          )}
          {badge && (
            <Badge variant={badgeTone} className="max-w-full truncate">
              {badge}
            </Badge>
          )}
        </div>
      )}
    </div>
  )

  if (to) {
    return (
      <Link to={to} className="block focus-visible:rounded-2xl">
        {inner}
      </Link>
    )
  }
  return inner
}
