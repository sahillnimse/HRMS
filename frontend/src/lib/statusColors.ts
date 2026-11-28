/**
 * Single unified status-color mapping across Kanban columns, DataTable badges,
 * analytics charts, emails, and PDFs (Phase A design system).
 */

export type StatusTone = 'brand' | 'secondary' | 'info' | 'warning' | 'success' | 'danger' | 'outline'

export interface StatusStyle {
  label: string
  tone: StatusTone
  badgeClass: string
  dotClass: string
  barGradient: string
  chartVar: string
}

export const STAGE_STATUS_MAP: Record<string, StatusStyle> = {
  applied: {
    label: 'Applied',
    tone: 'outline',
    badgeClass:
      'border-border bg-surface text-muted-foreground dark:bg-surface-raised dark:text-slate-300',
    dotClass: 'bg-slate-400',
    barGradient: 'from-brand-500 to-brand-400',
    chartVar: 'var(--chart-1)',
  },
  screened: {
    label: 'Screened',
    tone: 'info',
    badgeClass:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
    dotClass: 'bg-sky-500',
    barGradient: 'from-sky-500 to-cyan-400',
    chartVar: 'var(--chart-2)',
  },
  interview: {
    label: 'Interview',
    tone: 'brand',
    badgeClass:
      'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-400/30 dark:bg-brand-500/15 dark:text-brand-300',
    dotClass: 'bg-brand-500',
    barGradient: 'from-teal-500 to-brand-400',
    chartVar: 'var(--chart-3)',
  },
  offer: {
    label: 'Offer',
    tone: 'warning',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
    dotClass: 'bg-amber-500',
    barGradient: 'from-amber-500 to-orange-400',
    chartVar: 'var(--chart-4)',
  },
  hired: {
    label: 'Hired',
    tone: 'success',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
    barGradient: 'from-emerald-600 to-emerald-400',
    chartVar: 'var(--chart-5)',
  },
  rejected: {
    label: 'Rejected',
    tone: 'danger',
    badgeClass:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300',
    dotClass: 'bg-red-500',
    barGradient: 'from-rose-500 to-red-400',
    chartVar: 'var(--chart-6)',
  },
}

export const GENERAL_STATUS_MAP: Record<string, StatusStyle> = {
  ...STAGE_STATUS_MAP,
  open: {
    label: 'Open',
    tone: 'success',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
    barGradient: 'from-emerald-500 to-teal-400',
    chartVar: 'var(--chart-5)',
  },
  paused: {
    label: 'Paused',
    tone: 'warning',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
    dotClass: 'bg-amber-500',
    barGradient: 'from-amber-500 to-yellow-400',
    chartVar: 'var(--chart-4)',
  },
  closed: {
    label: 'Closed',
    tone: 'secondary',
    badgeClass:
      'border-border bg-secondary text-secondary-foreground dark:bg-surface-raised dark:text-slate-300',
    dotClass: 'bg-slate-400',
    barGradient: 'from-slate-500 to-slate-400',
    chartVar: 'var(--chart-7)',
  },
  scheduled: {
    label: 'Scheduled',
    tone: 'brand',
    badgeClass:
      'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-400/30 dark:bg-brand-500/15 dark:text-brand-300',
    dotClass: 'bg-brand-500',
    barGradient: 'from-brand-500 to-teal-400',
    chartVar: 'var(--chart-1)',
  },
  completed: {
    label: 'Completed',
    tone: 'success',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
    barGradient: 'from-emerald-600 to-emerald-400',
    chartVar: 'var(--chart-5)',
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'danger',
    badgeClass:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300',
    dotClass: 'bg-red-500',
    barGradient: 'from-red-500 to-rose-400',
    chartVar: 'var(--chart-6)',
  },
  pending: {
    label: 'Pending',
    tone: 'warning',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
    dotClass: 'bg-amber-500',
    barGradient: 'from-amber-500 to-orange-400',
    chartVar: 'var(--chart-4)',
  },
  info: {
    label: 'Info',
    tone: 'info',
    badgeClass:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
    dotClass: 'bg-sky-500',
    barGradient: 'from-sky-500 to-blue-400',
    chartVar: 'var(--chart-2)',
  },
  warning: {
    label: 'Warning',
    tone: 'warning',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
    dotClass: 'bg-amber-500',
    barGradient: 'from-amber-500 to-orange-400',
    chartVar: 'var(--chart-4)',
  },
  high: {
    label: 'High',
    tone: 'danger',
    badgeClass:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300',
    dotClass: 'bg-red-500',
    barGradient: 'from-red-500 to-rose-400',
    chartVar: 'var(--chart-6)',
  },
}

export function getStatusStyle(status: string): StatusStyle {
  const key = (status || '').toLowerCase().trim()
  return (
    GENERAL_STATUS_MAP[key] || {
      label: status ? status.replace(/_/g, ' ') : 'Unknown',
      tone: 'outline',
      badgeClass:
        'border-border bg-surface text-muted-foreground dark:bg-surface-raised dark:text-slate-300',
      dotClass: 'bg-slate-400',
      barGradient: 'from-brand-500 to-brand-400',
      chartVar: 'var(--chart-1)',
    }
  )
}
