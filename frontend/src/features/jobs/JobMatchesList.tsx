import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronUp, EyeOff, Sparkles, UserPlus } from 'lucide-react'
import { blindCandidateLabel } from '@/contexts/BlindModeContext'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ScoreBreakdownTooltip } from '@/components/ScoreBreakdownTooltip'
import { cn, formatRelativeDate, formatYears } from '@/lib/utils'
import type { JobMatchItem } from '@/types'

interface JobMatchesListProps {
  matches: JobMatchItem[]
  loading: boolean
  scoring: boolean
  blindMode: boolean
  canWrite: boolean
  compareIds: string[]
  addingId: string | null
  onToggleCompare: (candidateId: string) => void
  onRunMatch: () => void
  onAddCandidate: (candidateId: string) => void
}

export function JobMatchesList({
  matches,
  loading,
  scoring,
  blindMode,
  canWrite,
  compareIds,
  addingId,
  onToggleCompare,
  onRunMatch,
  onAddCandidate,
}: JobMatchesListProps) {
  const [expandedGapId, setExpandedGapId] = useState<string | null>(null)

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-24 w-full rounded-2xl" />
        ))}
      </div>
    )
  }

  if (matches.length === 0) {
    return (
      <EmptyState
        illustration="analytics"
        title="No match scores yet"
        description="Score every saved candidate against this job using deterministic skill coverage (45%), experience fit (25%), nice-to-have skills (15%), and semantic similarity (15%)."
        action={
          canWrite ? (
            <Button className="shadow-glow" loading={scoring} onClick={onRunMatch}>
              <Sparkles size={15} />
              Run Match Scoring
            </Button>
          ) : undefined
        }
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Select 2–3 candidates to compare side-by-side. Hover or click any score pill to inspect
          the full breakdown.
        </span>
        <span>Updated {formatRelativeDate(matches[0].computed_at)}</span>
      </div>

      {matches.map((m, idx) => {
        const cand = m.candidate
        const isSelected = compareIds.includes(m.candidate_id)
        const selectDisabled = !isSelected && compareIds.length >= 3
        return (
          <div
            key={m.id}
            className={cn(
              'rounded-2xl border bg-surface p-4 shadow-card transition',
              isSelected
                ? 'border-brand-400 ring-2 ring-brand-500/15'
                : 'border-border hover:border-brand-300/60',
            )}
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <button
                  type="button"
                  disabled={selectDisabled}
                  onClick={() => onToggleCompare(m.candidate_id)}
                  title={
                    isSelected
                      ? 'Remove from comparison'
                      : selectDisabled
                        ? 'Select up to 3 candidates'
                        : 'Select to compare'
                  }
                  className={cn(
                    'mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition',
                    isSelected
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : selectDisabled
                        ? 'cursor-not-allowed border-border bg-muted text-muted-foreground/40'
                        : 'border-input bg-surface text-transparent hover:border-brand-400',
                  )}
                  aria-label={isSelected ? 'Deselect candidate' : 'Select candidate to compare'}
                >
                  <Check size={13} />
                </button>

                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-foreground tabular-metric">
                  #{idx + 1}
                </span>

                {cand &&
                  (blindMode ? (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                      <EyeOff size={18} />
                    </div>
                  ) : (
                    <Avatar name={cand.full_name} size="md" />
                  ))}

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/candidates/${m.candidate_id}`}
                      className="truncate text-sm font-semibold text-foreground hover:text-brand-600 dark:hover:text-brand-300"
                    >
                      {blindMode ? blindCandidateLabel(m.candidate_id) : (cand?.full_name ?? 'Candidate')}
                    </Link>
                    {cand?.primary_domain && <Badge variant="brand">{cand.primary_domain}</Badge>}
                    {cand && (
                      <span className="text-xs text-muted-foreground">
                        {formatYears(cand.years_experience)}
                        {cand.city ? ` · ${cand.city}` : ''}
                      </span>
                    )}
                  </div>

                  {(m.breakdown?.why || m.explanation) && (
                    <p className="text-xs leading-5 text-muted-foreground">
                      {m.breakdown?.why || m.explanation}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {(m.breakdown?.matched_required_skills ?? []).slice(0, 5).map((sk) => (
                      <span
                        key={`mreq-${m.id}-${sk}`}
                        className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        {sk}
                      </span>
                    ))}
                    {(m.breakdown?.missing_required_skills ?? []).slice(0, 3).map((sk) => (
                      <span
                        key={`mmis-${m.id}-${sk}`}
                        className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 line-through decoration-rose-400 dark:bg-red-500/15 dark:text-red-300"
                      >
                        {sk}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setExpandedGapId((prev) => (prev === m.id ? null : m.id))}
                      aria-expanded={expandedGapId === m.id}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition hover:border-brand-300 hover:bg-accent hover:text-accent-foreground"
                    >
                      Skill-gap view
                      {expandedGapId === m.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                  </div>

                  {expandedGapId === m.id && (
                    <div className="mt-3 rounded-xl border border-border bg-surface-raised/80 p-3.5 text-xs space-y-2.5 animate-fade-in">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            Matched Required ({m.breakdown?.matched_required_skills?.length ?? 0})
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {(m.breakdown?.matched_required_skills ?? []).length > 0 ? (
                              m.breakdown.matched_required_skills.map((sk) => (
                                <span
                                  key={`gmr-${m.id}-${sk}`}
                                  className="rounded bg-emerald-100/80 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                                >
                                  {sk}
                                </span>
                              ))
                            ) : (
                              <span className="text-muted-foreground">None</span>
                            )}
                          </div>
                        </div>

                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-red-300">
                            Missing Required ({m.breakdown?.missing_required_skills?.length ?? 0})
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {(m.breakdown?.missing_required_skills ?? []).length > 0 ? (
                              m.breakdown.missing_required_skills.map((sk) => (
                                <span
                                  key={`gmis-${m.id}-${sk}`}
                                  className="rounded bg-rose-100/80 px-1.5 py-0.5 text-[11px] font-medium text-rose-800 dark:bg-red-500/20 dark:text-red-200"
                                >
                                  {sk}
                                </span>
                              ))
                            ) : (
                              <span className="font-medium text-emerald-700 dark:text-emerald-300">
                                All covered
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                            Adjacent / Transferable ({m.breakdown?.adjacent_skills?.length ?? 0})
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {(m.breakdown?.adjacent_skills ?? []).length > 0 ? (
                              (m.breakdown.adjacent_skills ?? []).map((adj, aIdx) => (
                                <span
                                  key={`gadj-${m.id}-${aIdx}`}
                                  title={adj.relation}
                                  className="rounded bg-sky-100/80 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-500/20 dark:text-sky-200"
                                >
                                  {adj.candidate_skill} → {adj.required_skill}
                                </span>
                              ))
                            ) : (
                              <span className="text-muted-foreground">None detected</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground tabular-metric">
                        <span>
                          Experience fit:{' '}
                          <span className="font-semibold text-foreground">
                            {m.breakdown?.candidate_years ?? 0} yrs
                          </span>{' '}
                          {m.breakdown?.job_min_years != null || m.breakdown?.job_max_years != null
                            ? `(target ${m.breakdown?.job_min_years ?? 0}–${m.breakdown?.job_max_years ?? '15+'} yrs · ${Math.round(m.breakdown?.experience_score ?? 0)}%)`
                            : `(${Math.round(m.breakdown?.experience_score ?? 0)}%)`}
                        </span>
                        <span>
                          Semantic fit:{' '}
                          <span className="font-semibold text-foreground">
                            {Math.round(m.breakdown?.semantic_score ?? 0)}%
                          </span>{' '}
                          ({m.breakdown?.semantic_mode === 'embedding' ? 'vector' : 'lexical'})
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-col lg:items-end">
                <ScoreBreakdownTooltip score={m.score} breakdown={m.breakdown} align="right" />

                {m.in_pipeline ? (
                  <Badge variant="secondary" className="capitalize">
                    In pipeline · {m.application_stage || 'applied'}
                  </Badge>
                ) : canWrite ? (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={addingId === m.candidate_id}
                    onClick={() => onAddCandidate(m.candidate_id)}
                  >
                    <UserPlus size={13} />
                    Add to Pipeline
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
