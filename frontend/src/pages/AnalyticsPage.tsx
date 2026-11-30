import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download, Filter, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { useBlindMode } from '@/contexts/BlindModeContext'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { AnalyticsKpiRow } from '@/features/analytics/AnalyticsKpiRow'
import { AnalyticsFunnelAndVelocity } from '@/features/analytics/AnalyticsFunnelAndVelocity'
import { AnalyticsSourcesAndStuck } from '@/features/analytics/AnalyticsSourcesAndStuck'
import { cn } from '@/lib/utils'
import type {
  FunnelAnalytics,
  JobItem,
  SourcesAnalytics,
  StuckCandidatesAnalytics,
  TimeInStageAnalytics,
  TimeToHireAnalytics,
} from '@/types'

function isoDateDaysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString().slice(0, 10)
}

export default function AnalyticsPage() {
  const { blindMode } = useBlindMode()
  const [searchParams, setSearchParams] = useSearchParams()

  const [jobId, setJobId] = useState(() => searchParams.get('job') || '')
  const [startDate, setStartDate] = useState(() => searchParams.get('start') || '')
  const [endDate, setEndDate] = useState(() => searchParams.get('end') || '')
  const [showThresholdControls, setShowThresholdControls] = useState(false)
  const [appliedDays, setAppliedDays] = useState('7')
  const [screenedDays, setScreenedDays] = useState('7')
  const [interviewDays, setInterviewDays] = useState('10')
  const [offerDays, setOfferDays] = useState('7')

  useEffect(() => {
    const next = new URLSearchParams()
    if (jobId) next.set('job', jobId)
    if (startDate) next.set('start', startDate)
    if (endDate) next.set('end', endDate)
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [jobId, startDate, endDate, searchParams, setSearchParams])

  const { data: jobs = [] } = useQuery({
    queryKey: queryKeys.jobs.list({ scope: 'analytics-filter' }),
    queryFn: async () => (await api.get<JobItem[]>('/jobs')).data || [],
  })

  const commonParams: Record<string, string | number | boolean> = {}
  if (jobId) commonParams.job_id = jobId
  if (startDate) commonParams.start_date = startDate
  if (endDate) commonParams.end_date = endDate

  const stuckParams: Record<string, string | number | boolean> = {
    ...commonParams,
    blind: blindMode,
  }
  const pApplied = Number(appliedDays)
  const pScreened = Number(screenedDays)
  const pInterview = Number(interviewDays)
  const pOffer = Number(offerDays)
  if (Number.isFinite(pApplied) && pApplied >= 1) stuckParams.applied_days = pApplied
  if (Number.isFinite(pScreened) && pScreened >= 1) stuckParams.screened_days = pScreened
  if (Number.isFinite(pInterview) && pInterview >= 1) stuckParams.interview_days = pInterview
  if (Number.isFinite(pOffer) && pOffer >= 1) stuckParams.offer_days = pOffer

  const analyticsQuery = useQuery({
    queryKey: queryKeys.analytics.funnel({ commonParams, stuckParams }),
    queryFn: async () => {
      const [funnelRes, tisRes, tthRes, srcRes, stuckRes] = await Promise.all([
        api.get<FunnelAnalytics>('/analytics/funnel', { params: commonParams }),
        api.get<TimeInStageAnalytics>('/analytics/time-in-stage', { params: commonParams }),
        api.get<TimeToHireAnalytics>('/analytics/time-to-hire', { params: commonParams }),
        api.get<SourcesAnalytics>('/analytics/sources', { params: commonParams }),
        api.get<StuckCandidatesAnalytics>('/analytics/stuck', { params: stuckParams }),
      ])
      return {
        funnel: funnelRes.data,
        timeInStage: tisRes.data,
        timeToHire: tthRes.data,
        sources: srcRes.data,
        stuck: stuckRes.data,
      }
    },
  })

  const applyRangePreset = (days: number | null) => {
    if (days === null) {
      setStartDate('')
      setEndDate('')
    } else {
      setStartDate(isoDateDaysAgo(days))
      setEndDate(new Date().toISOString().slice(0, 10))
    }
  }

  const loading = analyticsQuery.isLoading
  const data = analyticsQuery.data

  const handleExportCsv = () => {
    if (!data) return
    const rows: string[][] = [['Section', 'Metric / Stage', 'Count', 'Conversion / Detail']]
    data.funnel.stages.forEach((s) => {
      rows.push([
        'Funnel',
        s.stage,
        String(s.reached_count),
        s.conversion_from_previous_pct != null ? `${s.conversion_from_previous_pct}%` : '',
      ])
    })
    data.sources.sources.forEach((src) => {
      rows.push(['Source', src.source, String(src.candidates_count), `${src.hired_count} hired (${src.hire_rate_pct}%)`])
    })
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hrms-analytics-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        eyebrow="Hiring Intelligence"
        title="Hiring Analytics"
        description="Live funnel conversion, stage velocity, candidate source performance, and SLA bottleneck alerts derived directly from pipeline stage history."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={!data}
            >
              <Download size={15} />
              Export CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowThresholdControls((prev) => !prev)}
            >
              <SlidersHorizontal size={15} />
              Stuck SLA Thresholds
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => void analyticsQuery.refetch()}
              disabled={analyticsQuery.isFetching}
            >
              <RefreshCw size={15} className={cn(analyticsQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="analytics-job"
                  className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  <Filter size={12} className="text-brand-600 dark:text-brand-400" />
                  Job Requisition
                </label>
                <select
                  id="analytics-job"
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  className="w-full rounded-xl border border-input bg-surface-raised px-3 py-2 text-sm text-foreground transition focus:border-ring focus:bg-surface focus:outline-none"
                >
                  <option value="">All Jobs</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} ({j.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="analytics-start"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  From Date
                </label>
                <input
                  id="analytics-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-input bg-surface-raised px-3 py-2 text-sm text-foreground transition focus:border-ring focus:bg-surface focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="analytics-end"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  To Date
                </label>
                <input
                  id="analytics-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-xl border border-input bg-surface-raised px-3 py-2 text-sm text-foreground transition focus:border-ring focus:bg-surface focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyRangePreset(30)}
                className="rounded-lg border border-border bg-surface-raised px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition hover:border-brand-300 hover:bg-accent hover:text-accent-foreground"
              >
                Last 30d
              </button>
              <button
                type="button"
                onClick={() => applyRangePreset(90)}
                className="rounded-lg border border-border bg-surface-raised px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition hover:border-brand-300 hover:bg-accent hover:text-accent-foreground"
              >
                Last 90d
              </button>
              <button
                type="button"
                onClick={() => {
                  setJobId('')
                  applyRangePreset(null)
                }}
                className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition hover:text-foreground"
              >
                Reset
              </button>
            </div>
          </div>

          {showThresholdControls && (
            <div className="mt-4 border-t border-border pt-4 animate-fade-in">
              <p className="mb-2.5 text-xs font-semibold text-muted-foreground">
                Stuck-candidate alert thresholds (days in stage before flagging):
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Applied (days)', value: appliedDays, setter: setAppliedDays },
                  { label: 'Screened (days)', value: screenedDays, setter: setScreenedDays },
                  { label: 'Interview (days)', value: interviewDays, setter: setInterviewDays },
                  { label: 'Offer (days)', value: offerDays, setter: setOfferDays },
                ].map((item) => (
                  <label key={item.label} className="block">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {item.label}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={item.value}
                      onChange={(e) => item.setter(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-input bg-surface px-3 py-1.5 text-sm font-semibold text-foreground"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {analyticsQuery.error && (
        <div role="alert" className="rounded-2xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm font-medium text-coral-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
          {getErrorMessage(analyticsQuery.error, 'Failed to load hiring analytics.')}
        </div>
      )}

      <AnalyticsKpiRow
        loading={loading}
        funnel={data?.funnel ?? null}
        timeToHire={data?.timeToHire ?? null}
        stuck={data?.stuck ?? null}
      />

      <AnalyticsFunnelAndVelocity
        loading={loading}
        funnel={data?.funnel ?? null}
        timeInStage={data?.timeInStage ?? null}
      />

      <AnalyticsSourcesAndStuck
        loading={loading}
        sources={data?.sources ?? null}
        stuck={data?.stuck ?? null}
      />
    </div>
  )
}
