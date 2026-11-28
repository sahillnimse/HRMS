import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CheckCircle2, GitBranch } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { getStatusStyle } from '@/lib/statusColors'
import type { SourcesAnalytics, StuckCandidatesAnalytics } from '@/types'

interface AnalyticsSourcesAndStuckProps {
  loading: boolean
  sources: SourcesAnalytics | null
  stuck: StuckCandidatesAnalytics | null
}

export function AnalyticsSourcesAndStuck({
  loading,
  sources,
  stuck,
}: AnalyticsSourcesAndStuckProps) {
  const maxSourceVolume = useMemo(() => {
    if (!sources?.sources.length) return 1
    return Math.max(
      1,
      ...sources.sources.map((s) => Math.max(s.candidates_count, s.applications_count)),
    )
  }, [sources])

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border pb-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <GitBranch size={17} className="text-brand-600 dark:text-brand-400" />
              Candidate Sources
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pipeline volume and hire efficiency grouped by candidate source
            </p>
          </div>
          {sources && (
            <Badge variant="brand" className="text-[11px]">
              {sources.total_candidates} candidates
            </Badge>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-9 rounded-xl" />
              ))}
            </div>
          ) : !sources || sources.sources.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No source data available.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border text-sm">
                <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3">Source</th>
                    <th className="px-4 py-3 text-right">Candidates</th>
                    <th className="px-4 py-3 text-right">Applications</th>
                    <th className="px-4 py-3 text-right">Screened</th>
                    <th className="px-4 py-3 text-right">Interviewed</th>
                    <th className="px-4 py-3 text-right">Hired</th>
                    <th className="px-5 py-3 text-right">Hire Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sources.sources.map((src) => {
                    const volPct = Math.max(
                      6,
                      Math.round(
                        (Math.max(src.candidates_count, src.applications_count) / maxSourceVolume) *
                          100,
                      ),
                    )
                    return (
                      <tr key={src.source} className="transition hover:bg-surface-raised/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="font-semibold capitalize text-foreground">
                              {src.source.replace(/_/g, ' ')}
                            </span>
                            <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-muted sm:block">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${volPct}%`, backgroundColor: 'var(--chart-1)' }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-metric text-muted-foreground">
                          {src.candidates_count}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-metric text-foreground">
                          {src.applications_count}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-metric text-muted-foreground">
                          {src.screened_count}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-metric text-muted-foreground">
                          {src.interview_count}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-metric text-emerald-700 dark:text-emerald-300">
                          {src.hired_count}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-metric">
                          <Badge
                            variant={src.hire_rate_pct > 0 ? 'success' : 'outline'}
                            className="text-[11px]"
                          >
                            {src.hire_rate_pct.toFixed(1)}%
                          </Badge>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle
                size={17}
                className={(stuck?.total_stuck ?? 0) > 0 ? 'text-coral-500' : 'text-emerald-600'}
              />
              Stuck Candidates
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Active applications sitting in the same stage longer than configured SLA thresholds
            </p>
          </div>
          {stuck && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              {Object.entries(stuck.thresholds).map(([stageKey, daysVal]) => (
                <span
                  key={stageKey}
                  className="rounded-lg border border-border bg-surface-raised px-2 py-0.5 font-medium"
                >
                  {getStatusStyle(stageKey).label}: ≥{daysVal}d
                </span>
              ))}
            </div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-10 rounded-xl" />
              ))}
            </div>
          ) : !stuck || stuck.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                <CheckCircle2 size={24} />
              </span>
              <p className="mt-3 text-sm font-semibold text-foreground">
                No stuck candidates right now
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Every active application is within your stage SLA thresholds. Adjust thresholds
                above to audit tighter windows.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border text-sm">
                <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3">Candidate</th>
                    <th className="px-4 py-3">Job</th>
                    <th className="px-4 py-3">Stage</th>
                    <th className="px-4 py-3 text-right">Days in Stage</th>
                    <th className="px-4 py-3 text-right">SLA Limit</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stuck.items.map((row) => (
                    <tr key={row.application_id} className="transition hover:bg-coral-50/30">
                      <td className="px-5 py-3.5 font-semibold text-foreground">
                        <Link
                          to={`/candidates/${row.candidate_id}`}
                          className="hover:text-brand-700 hover:underline dark:hover:text-brand-300"
                        >
                          {row.candidate_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground">
                        <Link
                          to={`/jobs/${row.job_id}`}
                          className="hover:text-brand-700 hover:underline dark:hover:text-brand-300"
                        >
                          {row.job_title}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={row.stage} />
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold tabular-metric text-coral-600 dark:text-red-400">
                        {row.days_in_stage.toFixed(1)}d
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-metric text-muted-foreground">
                        {row.threshold_days}d
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          to={`/jobs/${row.job_id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-300"
                        >
                          Open Pipeline
                          <ArrowRight size={13} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
