import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  ClipboardList,
  Clock,
  FileWarning,
  Shield,
  TrendingUp,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useBlindMode } from '@/contexts/BlindModeContext'
import { StatCard } from '@/components/ui/StatCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

interface DashboardSummary {
  open_jobs: number
  interviews_this_week: number
  offers_pending: number
  avg_time_to_hire_days: number | null
  candidates_sparkline: number[]
  needs_attention: {
    stuck_candidates: number
    pending_scorecards: number
    failed_parses: number
    pending_erasures: number
  }
}

export function DashboardBentoPanel() {
  const { blindMode } = useBlindMode()
  const { data } = useQuery({
    queryKey: ['analytics', 'dashboard-summary', blindMode],
    queryFn: async () =>
      (
        await api.get<DashboardSummary>('/analytics/dashboard-summary', {
          params: blindMode ? { blind: true } : undefined,
        })
      ).data,
    refetchInterval: 60_000,
  })

  if (!data) return null

  const na = data.needs_attention
  const totalAttention =
    na.stuck_candidates + na.pending_scorecards + na.failed_parses + na.pending_erasures

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open Requisitions"
          value={data.open_jobs}
          sparkline={data.candidates_sparkline}
          badge="Active pipelines"
          badgeTone="brand"
          icon={Briefcase}
          to="/jobs"
        />
        <StatCard
          label="Interviews (7d)"
          value={data.interviews_this_week}
          badge="Scheduled this week"
          badgeTone="secondary"
          icon={Calendar}
          to="/interviews"
        />
        <StatCard
          label="Pending Offers"
          value={data.offers_pending}
          badge="Draft / Extended"
          badgeTone={data.offers_pending > 0 ? 'warning' : 'secondary'}
          icon={TrendingUp}
          to="/jobs"
        />
        <StatCard
          label="Avg Time to Hire"
          value={data.avg_time_to_hire_days != null ? `${data.avg_time_to_hire_days.toFixed(1)}d` : '—'}
          badge="Rolling average"
          badgeTone="success"
          icon={Clock}
          to="/analytics"
        />
      </div>

      {totalAttention > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <AlertTriangle size={15} className="text-coral-500" />
                Needs Attention
              </CardTitle>
              <Badge variant="warning">{totalAttention} item(s)</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {na.stuck_candidates > 0 && (
              <Link
                to="/analytics"
                className="flex items-center justify-between rounded-xl border border-coral-200/70 bg-coral-50/40 px-3.5 py-2.5 text-xs font-semibold text-foreground transition hover:border-coral-300 dark:border-red-500/30 dark:bg-red-500/10"
              >
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle size={14} className="text-coral-600 dark:text-red-400" />
                  Stuck Candidates
                </span>
                <Badge variant="destructive">{na.stuck_candidates}</Badge>
              </Link>
            )}
            {na.pending_scorecards > 0 && (
              <Link
                to="/interviews"
                className="flex items-center justify-between rounded-xl border border-amber-200/70 bg-amber-50/50 px-3.5 py-2.5 text-xs font-semibold text-foreground transition hover:border-amber-300 dark:border-amber-500/30 dark:bg-amber-500/10"
              >
                <span className="inline-flex items-center gap-2">
                  <ClipboardList size={14} className="text-amber-600 dark:text-amber-400" />
                  Pending Scorecards
                </span>
                <Badge variant="warning">{na.pending_scorecards}</Badge>
              </Link>
            )}
            {na.failed_parses > 0 && (
              <Link
                to="/upload"
                className="flex items-center justify-between rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-xs font-semibold text-foreground transition hover:border-brand-300"
              >
                <span className="inline-flex items-center gap-2">
                  <FileWarning size={14} className="text-muted-foreground" />
                  Failed CV Parses
                </span>
                <Badge variant="secondary">{na.failed_parses}</Badge>
              </Link>
            )}
            {na.pending_erasures > 0 && (
              <Link
                to="/privacy"
                className="flex items-center justify-between rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-xs font-semibold text-foreground transition hover:border-brand-300"
              >
                <span className="inline-flex items-center gap-2">
                  <Shield size={14} className="text-brand-600 dark:text-brand-400" />
                  DPDP Erasures Due
                </span>
                <Badge variant="warning">{na.pending_erasures}</Badge>
              </Link>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
