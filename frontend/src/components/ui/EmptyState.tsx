import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface EmptyStateProps {
  title: string
  description: string
  illustration?: 'search' | 'candidates' | 'jobs' | 'analytics' | 'shield'
  action?: ReactNode
  className?: string
}

function IllustrationSvg({ kind }: { kind: NonNullable<EmptyStateProps['illustration']> }) {
  return (
    <svg
      viewBox="0 0 120 90"
      className="mx-auto mb-3 h-20 w-28"
      aria-hidden="true"
      fill="none"
    >
      <rect x="14" y="14" width="92" height="62" rx="14" fill="hsl(var(--surface-raised))" stroke="hsl(var(--border))" strokeWidth="1.5" />
      {kind === 'search' && (
        <>
          <circle cx="55" cy="43" r="14" stroke="var(--chart-1)" strokeWidth="2.5" />
          <line x1="65" y1="53" x2="77" y2="65" stroke="var(--chart-1)" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      {kind === 'candidates' && (
        <>
          <circle cx="48" cy="37" r="9" fill="var(--chart-1)" opacity="0.22" stroke="var(--chart-1)" strokeWidth="2" />
          <path d="M33 62c2-9 9-13 15-13s13 4 15 13" stroke="var(--chart-1)" strokeWidth="2" strokeLinecap="round" />
          <rect x="68" y="32" width="24" height="5" rx="2.5" fill="var(--chart-2)" opacity="0.55" />
          <rect x="68" y="42" width="18" height="4" rx="2" fill="hsl(var(--border))" />
          <rect x="68" y="51" width="21" height="4" rx="2" fill="hsl(var(--border))" />
        </>
      )}
      {kind === 'jobs' && (
        <>
          <rect x="34" y="34" width="52" height="32" rx="7" stroke="var(--chart-2)" strokeWidth="2" />
          <path d="M49 34v-5a4 4 0 0 1 4-4h14a4 4 0 0 1 4 4v5" stroke="var(--chart-2)" strokeWidth="2" />
          <line x1="34" y1="47" x2="86" y2="47" stroke="var(--chart-1)" strokeWidth="1.8" />
        </>
      )}
      {kind === 'analytics' && (
        <>
          <rect x="32" y="50" width="10" height="16" rx="3" fill="var(--chart-1)" opacity="0.7" />
          <rect x="48" y="40" width="10" height="26" rx="3" fill="var(--chart-2)" opacity="0.8" />
          <rect x="64" y="30" width="10" height="36" rx="3" fill="var(--chart-1)" />
          <rect x="80" y="36" width="10" height="30" rx="3" fill="var(--chart-5)" opacity="0.85" />
        </>
      )}
      {kind === 'shield' && (
        <>
          <path
            d="M60 24 80 32v14c0 12-8.5 21.5-20 25-11.5-3.5-20-13-20-25V32l20-8Z"
            fill="var(--chart-5)"
            opacity="0.16"
            stroke="var(--chart-5)"
            strokeWidth="2"
          />
          <path d="m52 46 5.5 5.5L69 40" stroke="var(--chart-5)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  )
}

export function EmptyState({
  title,
  description,
  illustration = 'search',
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-border bg-surface p-10 text-center shadow-card',
        className,
      )}
    >
      <IllustrationSvg kind={illustration} />
      <h3 className="font-display text-base font-semibold text-foreground">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
