import { Link } from 'react-router-dom'
import { Tag, UserPlus } from 'lucide-react'
import { blindCandidateLabel } from '@/contexts/BlindModeContext'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatYears } from '@/lib/utils'
import type { ResurfacedCandidateItem } from '@/types'

interface JobSilverMedalistsTabProps {
  resurfaced: ResurfacedCandidateItem[]
  loading: boolean
  blindMode: boolean
  canWrite: boolean
  addingId: string | null
  onAddCandidate: (candidateId: string) => void
}

export function JobSilverMedalistsTab({
  resurfaced,
  loading,
  blindMode,
  canWrite,
  addingId,
  onAddCandidate,
}: JobSilverMedalistsTabProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-brand-200/70 bg-brand-50/40 px-4 py-3 text-xs text-foreground dark:border-brand-400/30 dark:bg-brand-500/10">
        <strong className="text-brand-900 dark:text-brand-300">Silver-Medalist Resurfacing:</strong>{' '}
        Surfaces strong past candidates who reached <b>Interview</b> or <b>Offer</b> on other roles
        and are not yet in this job&apos;s pipeline, ranked deterministically against this JD.
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : resurfaced.length === 0 ? (
        <EmptyState
          illustration="candidates"
          title="No silver-medalist matches found yet"
          description="Once candidates reach Interview or Offer stages on other job requisitions, high-fit profiles will automatically surface here for one-click re-engagement."
        />
      ) : (
        <div className="space-y-3">
          {resurfaced.map((c) => {
            const label = blindMode ? blindCandidateLabel(c.candidate_id) : c.full_name
            return (
              <div
                key={c.candidate_id}
                className="rounded-2xl border border-border bg-surface p-4 shadow-card transition hover:border-brand-300"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={label} size="md" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/candidates/${c.candidate_id}`}
                          className="truncate text-sm font-semibold text-foreground hover:text-brand-600 dark:hover:text-brand-300"
                        >
                          {label}
                        </Link>
                        <Badge variant="brand" className="capitalize">
                          Past {c.past_highest_stage} · {c.past_job_title}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {c.primary_domain} · {formatYears(c.years_experience)}
                        </span>
                      </div>

                      <p className="text-xs text-muted-foreground">{c.why}</p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {c.matched_required_skills.map((sk) => (
                          <span
                            key={`rm-${c.candidate_id}-${sk}`}
                            className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/20"
                          >
                            {sk}
                          </span>
                        ))}
                        {c.missing_required_skills.slice(0, 4).map((sk) => (
                          <span
                            key={`rmis-${c.candidate_id}-${sk}`}
                            className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200/70 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/20"
                          >
                            Missing: {sk}
                          </span>
                        ))}
                        {c.talent_pools.map((pool) => (
                          <span
                            key={`rpool-${c.candidate_id}-${pool}`}
                            className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-800 dark:bg-brand-500/15 dark:text-brand-300"
                          >
                            <Tag size={10} />
                            {pool}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 lg:flex-col lg:items-end">
                    <Badge
                      variant={
                        c.match_score >= 70
                          ? 'success'
                          : c.match_score >= 45
                            ? 'brand'
                            : 'secondary'
                      }
                      className="text-xs font-bold tabular-metric"
                    >
                      {Math.round(c.match_score)}% match
                    </Badge>
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={addingId === c.candidate_id}
                        onClick={() => onAddCandidate(c.candidate_id)}
                      >
                        <UserPlus size={13} />
                        Add to Pipeline
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
