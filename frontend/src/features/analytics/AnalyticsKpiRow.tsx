import { AlertTriangle, CheckCircle2, Clock, TrendingUp, Users } from 'lucide-react'
import { StatCard } from '@/components/ui/StatCard'
import type { FunnelAnalytics, StuckCandidatesAnalytics, TimeToHireAnalytics } from '@/types'

function formatDays(val: number | null | undefined): string {
  if (val === null || val === undefined) return '—'
  return `${val.toFixed(1)}d`
}

interface AnalyticsKpiRowProps {
  loading: boolean
  funnel: FunnelAnalytics | null
  timeToHire: TimeToHireAnalytics | null
  stuck: StuckCandidatesAnalytics | null
}

export function AnalyticsKpiRow({ loading, funnel, timeToHire, stuck }: AnalyticsKpiRowProps) {
  const stuckCount = stuck?.total_stuck ?? 0

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Total Applications"
        value={loading ? '—' : (funnel?.total_applications ?? 0)}
        badge={`${funnel?.active_applications ?? 0} active · ${funnel?.rejected_count ?? 0} rejected`}
        badgeTone="brand"
        icon={Users}
        loading={loading}
      />
      <StatCard
        label="Overall Hire Rate"
        value={loading ? '—' : `${(funnel?.overall_hire_rate_pct ?? 0).toFixed(1)}%`}
        badge={`${funnel?.hired_count ?? 0} hired of ${funnel?.total_applications ?? 0}`}
        badgeTone="success"
        icon={TrendingUp}
        iconTint="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
        accentBar="from-emerald-500 to-teal-400"
        loading={loading}
      />
      <StatCard
        label="Median Time to Hire"
        value={loading ? '—' : formatDays(timeToHire?.median_days)}
        badge={
          timeToHire && timeToHire.hired_count > 0
            ? `Avg ${formatDays(timeToHire.avg_days)} · ${formatDays(timeToHire.min_days)}–${formatDays(timeToHire.max_days)}`
            : 'No hires in period'
        }
        badgeTone="secondary"
        icon={Clock}
        iconTint="bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300"
        accentBar="from-sky-500 to-brand-400"
        loading={loading}
      />
      <StatCard
        label="Stuck Candidates"
        value={loading ? '—' : stuckCount}
        badge={stuckCount > 0 ? 'Exceeding stage SLA' : 'All within SLA'}
        badgeTone={stuckCount > 0 ? 'destructive' : 'success'}
        icon={stuckCount > 0 ? AlertTriangle : CheckCircle2}
        iconTint={
          stuckCount > 0
            ? 'bg-coral-100 text-coral-600 dark:bg-red-500/15 dark:text-red-300'
            : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300'
        }
        accentBar={stuckCount > 0 ? 'from-coral-500 to-red-500' : 'from-emerald-500 to-teal-400'}
        loading={loading}
      />
    </div>
  )
}
