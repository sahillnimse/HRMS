import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Calendar } from 'lucide-react'
import type { InterviewItem, StuckCandidatesAnalytics } from '@/types'

interface DashboardActionStripProps {
  upcomingInterviews: InterviewItem[]
  stuckSummary: StuckCandidatesAnalytics | null
}

export function DashboardActionStrip({
  upcomingInterviews,
  stuckSummary,
}: DashboardActionStripProps) {
  if (upcomingInterviews.length === 0 && (stuckSummary?.total_stuck ?? 0) === 0) {
    return null
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 animate-fade-in">
      {upcomingInterviews.length > 0 && (
        <Link
          to="/interviews"
          className="group flex items-center justify-between gap-3 rounded-2xl border border-brand-200/80 bg-gradient-to-r from-brand-50/70 to-surface px-4 py-3 shadow-sm transition hover:border-brand-300 hover:shadow-card dark:border-brand-400/30 dark:from-brand-500/15"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Calendar size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground">
                {upcomingInterviews.length} Upcoming Interview
                {upcomingInterviews.length === 1 ? '' : 's'}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Next: {upcomingInterviews[0].round_name}
                {upcomingInterviews[0].candidate_name
                  ? ` · ${upcomingInterviews[0].candidate_name}`
                  : ''}
              </p>
            </div>
          </div>
          <ArrowRight
            size={15}
            className="shrink-0 text-brand-600 transition-transform group-hover:translate-x-0.5 dark:text-brand-400"
          />
        </Link>
      )}

      {(stuckSummary?.total_stuck ?? 0) > 0 && (
        <Link
          to="/analytics"
          className="group flex items-center justify-between gap-3 rounded-2xl border border-coral-200/80 bg-gradient-to-r from-coral-50/70 to-surface px-4 py-3 shadow-sm transition hover:border-coral-300 hover:shadow-card dark:border-red-500/30 dark:from-red-500/15"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-coral-500 text-white">
              <AlertTriangle size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground">
                {stuckSummary!.total_stuck} Stuck Candidate
                {stuckSummary!.total_stuck === 1 ? '' : 's'} Past Stage SLA
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Longest: {stuckSummary!.items[0]?.candidate_name} (
                {stuckSummary!.items[0]?.days_in_stage.toFixed(0)}d in{' '}
                {stuckSummary!.items[0]?.stage})
              </p>
            </div>
          </div>
          <ArrowRight
            size={15}
            className="shrink-0 text-coral-600 transition-transform group-hover:translate-x-0.5 dark:text-red-400"
          />
        </Link>
      )}
    </div>
  )
}
