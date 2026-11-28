import { useMemo } from 'react'
import { BarChart3, Clock } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { FunnelChart } from '@/components/ui/ChartKit'
import { getStatusStyle } from '@/lib/statusColors'
import type { FunnelAnalytics, TimeInStageAnalytics } from '@/types'

function formatDays(val: number | null | undefined): string {
  if (val === null || val === undefined) return '—'
  return `${val.toFixed(1)}d`
}

interface AnalyticsFunnelAndVelocityProps {
  loading: boolean
  funnel: FunnelAnalytics | null
  timeInStage: TimeInStageAnalytics | null
}

export function AnalyticsFunnelAndVelocity({
  loading,
  funnel,
  timeInStage,
}: AnalyticsFunnelAndVelocityProps) {
  const maxStageDays = useMemo(() => {
    if (!timeInStage?.stages.length) return 1
    return Math.max(
      1,
      ...timeInStage.stages.map((s) => Math.max(s.avg_days ?? 0, s.median_days ?? 0)),
    )
  }, [timeInStage])

  const funnelChartData = useMemo(
    () =>
      (funnel?.stages || []).map((stage) => {
        const style = getStatusStyle(stage.stage)
        return {
          label: style.label,
          value: stage.reached_count,
          sublabel: `${stage.conversion_from_applied_pct ?? 0}% · ${stage.current_count} now`,
          color: style.chartVar,
        }
      }),
    [funnel],
  )

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border pb-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 size={17} className="text-brand-600 dark:text-brand-400" />
              Hiring Funnel Conversion
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Cumulative candidates reaching each stage from ApplicationEvent history
            </p>
          </div>
          {funnel && (
            <Badge variant="outline" className="text-[11px]">
              {funnel.rejected_count} rejected
            </Badge>
          )}
        </CardHeader>
        <CardContent className="p-5">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="skeleton h-11 rounded-xl" />
              ))}
            </div>
          ) : !funnel || funnel.total_applications === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No applications recorded for the selected filters yet.
            </p>
          ) : (
            <FunnelChart title="Hiring Funnel Conversion" data={funnelChartData} />
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock size={17} className="text-sky-600 dark:text-sky-400" />
            Time in Stage
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Completed stage transitions (median &amp; average days)
          </p>
        </CardHeader>
        <CardContent className="p-5">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="skeleton h-12 rounded-xl" />
              ))}
            </div>
          ) : !timeInStage ? null : (
            <div className="space-y-3.5">
              {timeInStage.stages.map((item) => {
                const style = getStatusStyle(item.stage)
                const avgPct =
                  item.avg_days !== null
                    ? Math.max(6, Math.round((item.avg_days / maxStageDays) * 100))
                    : 0
                const medPct =
                  item.median_days !== null
                    ? Math.max(6, Math.round((item.median_days / maxStageDays) * 100))
                    : 0
                return (
                  <div
                    key={item.stage}
                    className="rounded-xl border border-border bg-surface-raised/70 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground">{style.label}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {item.sample_count} transition{item.sample_count === 1 ? '' : 's'}
                      </span>
                    </div>
                    {item.sample_count === 0 ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        No completed transitions yet
                      </p>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="w-12 text-[11px] font-medium text-muted-foreground">
                            Median
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${medPct}%`, backgroundColor: 'var(--chart-1)' }}
                            />
                          </div>
                          <span className="w-11 text-right text-xs font-bold tabular-metric text-foreground">
                            {formatDays(item.median_days)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-12 text-[11px] font-medium text-muted-foreground">
                            Avg
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${avgPct}%`, backgroundColor: 'var(--chart-2)' }}
                            />
                          </div>
                          <span className="w-11 text-right text-xs font-semibold tabular-metric text-muted-foreground">
                            {formatDays(item.avg_days)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
